import {createPublicClient,http,fallback,getAddress,type Hex} from 'viem';
import {base,mainnet} from 'viem/chains';
import {TransferJournal} from './journal';
import {validateStablecoinAmount} from './bridgeKit';
import {documentedMainnetContracts} from './trustedContracts';
import {inspectMainnetTransfer} from './mainnetRecovery';
const networks={0:{chain:mainnet,token:'0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',urls:['https://ethereum-rpc.publicnode.com','https://eth.drpc.org']},6:{chain:base,token:'0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',urls:['https://base-rpc.publicnode.com','https://base.drpc.org']}} as const;
const hash=(x:unknown):x is Hex=>typeof x==='string'&&/^0x[0-9a-fA-F]{64}$/.test(x);
function network(domain:unknown){if(domain!==0&&domain!==6)throw new Error('Direct USDC evidence is currently limited to Ethereum and Base');const n=networks[domain];return {domain,chainId:n.chain.id,token:getAddress(n.token),client:createPublicClient({transport:fallback(n.urls.map(url=>http(url,{timeout:10000,retryCount:0})),{retryCount:0})}),transmitter:documentedMainnetContracts(domain).messageTransmitter};}
export async function inspectRecordedMainnetUsdc(id:string){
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
 const evidence=await inspectMainnetTransfer(id,{source:source.client,destination:destination.client,sourceChainId:source.chainId,destinationChainId:destination.chainId,sourceTransmitter:source.transmitter,destinationTransmitter:destination.transmitter,sourceHash:record.sourceTx,destinationHash:record.destinationTx,destinationToken:destination.token,message:item.message as Hex,attestation:item.attestation as Hex,expected:{sourceDomain:source.domain,destinationDomain:destination.domain,burnToken:source.token,amount:validateStablecoinAmount(intent.review.amount),recipient:getAddress(intent.review.recipient)}});
 return evidence.status==='candidate-settlement-evidence'?'Candidate finalized delivery — historical contract/attester authentication still required':evidence.status==='candidate-delivery-evidence'?'Candidate delivery — finality or authentication pending':evidence.status==='destination-evidence-required'?'Nonce consumed — destination receipt required':'Candidate unused nonce — retry remains disabled';
}
