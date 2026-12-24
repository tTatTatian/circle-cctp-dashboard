import {boundMainnetRecoveryMessage,verifyBoundMainnetRecoveryAuthorization} from './mainnetRecoveryAuthorization';
import {bindDirectUsdcCalldata} from './usdcV2Intent';
import {stringToHex,type EIP1193Provider} from 'viem';
import {createPublicClient,http,fallback,getAddress,parseAbiItem,type Hex} from 'viem';
import {documentedUsdcNetwork} from './usdcEvmNetworks';
import {scanNonceReceipt} from './nonceReceiptScan';
import {TransferJournal} from './journal';
import {validateStablecoinAmount} from './bridgeKit';
import {inspectMainnetTransfer} from './mainnetRecovery';
const hash=(x:unknown):x is Hex=>typeof x==='string'&&/^0x[0-9a-fA-F]{64}$/.test(x);
function network(domain:unknown){const n=documentedUsdcNetwork(domain);return {...n,client:createPublicClient({transport:fallback(n.urls.map(url=>http(url,{timeout:10000,retryCount:0})),{retryCount:0})}),transmitter:n.messageTransmitter};}
const received=parseAbiItem('event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)');
export async function inspectRecordedMainnetUsdc(id:string,authorization?:Parameters<typeof inspectMainnetTransfer>[2]){
 const storage=window.localStorage;
 const record=new TransferJournal(storage,'mainnet').list().find(r=>r.id===id);
 if(!record||!hash(record.sourceTx)||record.destinationTx!==undefined&&!hash(record.destinationTx))throw Error('Valid recorded EVM transaction required');
 const intent=JSON.parse(storage.getItem('circle-mainnet-intent:'+id)??'null');
 if(intent?.route?.asset!=='USDC'||intent.route.protocol!=='CCTP_V2')throw Error('Recorded USDC V2 intent required');
 const source=network(intent.route.source),destination=network(intent.route.destination);
 if(source.domain===destination.domain)throw Error('Invalid route');
 const url=new URL('https://iris-api.circle.com/v2/messages/'+source.domain);
 url.searchParams.set('transactionHash',record.sourceTx);
 const response=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('Circle lookup HTTP '+response.status);
 const data=await response.json();
 if(!Array.isArray(data?.messages)||data.messages.length>1)throw Error('Ambiguous Circle message');
 const item=data.messages[0];
 if(!item||item.status!=='complete')return 'Awaiting Circle attestation — no retry authorized';
 if(typeof item.message!=='string'||!/^0x[0-9a-fA-F]{752}$/.test(item.message)||typeof item.attestation!=='string'||!/^0x(?:[0-9a-fA-F]{2})+$/.test(item.attestation))throw Error('Malformed or unsupported direct USDC message');
 const input:Parameters<typeof inspectMainnetTransfer>[1]={source:source.client,destination:destination.client,sourceChainId:source.chainId,destinationChainId:destination.chainId,sourceTransmitter:source.transmitter,destinationTransmitter:destination.transmitter,sourceHash:record.sourceTx,destinationHash:record.destinationTx,destinationToken:destination.token,message:item.message as Hex,attestation:item.attestation as Hex,expected:{sourceDomain:source.domain,destinationDomain:destination.domain,burnToken:source.token,amount:validateStablecoinAmount(intent.review.amount),recipient:getAddress(intent.review.recipient)}};
 const outstanding=(e:Awaited<ReturnType<typeof inspectMainnetTransfer>>)=>'missingSettlementEvidence' in e&&Array.isArray(e.missingSettlementEvidence)?e.missingSettlementEvidence.join(', '):'Settlement evidence unavailable — authentication required';
 const historicalStatus=(e:Awaited<ReturnType<typeof inspectMainnetTransfer>>)=>'historicalTraceStatus' in e?'; historical trace evidence: '+e.historicalTraceStatus+' (not independent execution proof)':'';
 let evidence=await inspectMainnetTransfer(id,input,authorization);
 if(evidence.status==='destination-evidence-required'&&!record.destinationTx){
  const block=await source.client.getBlock({blockNumber:evidence.source.blockNumber});
  const finalized=await destination.client.getBlock({blockTag:'finalized'});
  const latest=await destination.client.getBlockNumber();
  const nonce=evidence.assessment.nonce as Hex;
  const scanned=await scanNonceReceipt(storage,id,[source.chainId,destination.chainId,record.sourceTx.toLowerCase(),block.hash,nonce.toLowerCase()].join(':'),block.timestamp,{latest,finalized:finalized.number},{
   block:async n=>{const b=await destination.client.getBlock({blockNumber:n});return {number:b.number,hash:b.hash,timestamp:b.timestamp};},
   logs:(fromBlock,toBlock)=>destination.client.getLogs({address:destination.transmitter,event:received,args:{nonce},fromBlock,toBlock,strict:true})
  },'mainnet');
  if(!scanned.hash)return 'Nonce consumed — searching bounded receipt ranges (next block '+scanned.nextBlock+')';
  evidence=await inspectMainnetTransfer(id,{...input,destinationHash:scanned.hash},authorization);
  return 'Discovered destination candidate '+scanned.hash+' — '+evidence.status+'; not recorded or settled. Outstanding verification: '+outstanding(evidence)+historicalStatus(evidence);
 }
 if(evidence.status==='candidate-settlement-evidence')return 'Candidate finalized delivery — outstanding verification: '+outstanding(evidence)+historicalStatus(evidence);
 return evidence.status==='candidate-delivery-evidence'?'Candidate delivery — finality or authentication pending':evidence.status==='destination-evidence-required'?'Nonce consumed — destination receipt required':'Candidate unused nonce — retry remains disabled';
}

export async function authorizeRecordedMainnetInspection(id:string,provider:EIP1193Provider){
 const record=new TransferJournal(window.localStorage,'mainnet').list().find(r=>r.id===id);
 const raw=window.localStorage.getItem('circle-mainnet-intent:'+id);
 if(!record||!hash(record.sourceTx)||!raw)throw Error('Recorded source transaction required');
 const {route,review}=JSON.parse(raw);
 if(route.asset!=='USDC'||route.protocol!=='CCTP_V2'||!['FAST','SLOW'].includes(route.speed))throw Error('Unsupported recovery route');
 const source=network(route.source),destination=network(route.destination);
 const wallet=getAddress(review.wallet);
 const accounts=await provider.request({method:'eth_accounts'});
 if(!accounts[0]||getAddress(accounts[0])!==wallet)throw Error('Connect the original source wallet first');
 const tx=await source.client.getTransaction({hash:record.sourceTx});
 if(tx.hash.toLowerCase()!==record.sourceTx.toLowerCase()||tx.value!==0n)throw Error('Original burn mismatch');
 const intent={sourceDomain:source.domain,destinationDomain:destination.domain,sender:wallet,recipient:getAddress(review.recipient),burnToken:source.token,destinationToken:destination.token,amount:validateStablecoinAmount(review.amount)};
 const {maxFee}=bindDirectUsdcCalldata(tx,{...intent,wallet,sourceMessenger:source.tokenMessenger,destinationMessenger:destination.tokenMessenger,speed:route.speed});
 const policy={speed:route.speed as 'FAST'|'SLOW',maxFee};
 const expiresAt=Math.floor(Date.now()/1000)+600;
 const message=boundMainnetRecoveryMessage(intent,id,record.sourceTx,expiresAt,policy);
 const currentAccounts=await provider.request({method:'eth_accounts'});
 if(!currentAccounts[0]||getAddress(currentAccounts[0])!==wallet)throw Error('Wallet changed before inspection signature');
 const signature=await provider.request({method:'personal_sign',params:[stringToHex(message),wallet]});
 if(typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))throw Error('Invalid EOA inspection signature format');
 const signedAccounts=await provider.request({method:'eth_accounts'});
 if(!signedAccounts[0]||getAddress(signedAccounts[0])!==wallet)throw Error('Wallet changed during inspection signature');
 await verifyBoundMainnetRecoveryAuthorization(intent,id,record.sourceTx,expiresAt,policy,signature);
 if(window.localStorage.getItem('circle-mainnet-intent:'+id)!==raw||JSON.stringify(new TransferJournal(window.localStorage,'mainnet').list().find(r=>r.id===id))!==JSON.stringify(record))throw Error('Recovery record changed during signing');
 return {expiresAt,signature};
}
