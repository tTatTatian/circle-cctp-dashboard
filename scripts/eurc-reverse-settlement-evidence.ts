import {createPublicClient,http,parseAbiItem,getAddress,formatUnits,type Hex} from 'viem';
import {mainnet} from 'viem/chains';
import {fetchMainnetEurcRegistry,mainnetEurcTokenId} from '../src/protocol/cctpxRegistry';
import {decodeCctpxDirectTransfer} from '../src/protocol/cctpxDecoder';
import {getEurcDirectForwardStatus} from '../src/protocol/eurcDirectForwardStatus';
import {inspectEurcSettlementWithPeers} from '../src/protocol/cctpxAuthenticatedSettlement';
import {pacedFetch,settlementReceiptClients,validateChainstackArchiveUrl} from '../src/protocol/cctpxDestinationRpc';
import {quoteEurcDirect} from '../src/protocol/eurcDirectPlan';
import {verifyEurcQuoteSignature} from '../src/protocol/eurcQuoteSignature';
import {verifyEurcQuoteDeadline} from '../src/protocol/eurcQuoteDeadline';
import {writeFileSync} from 'node:fs';
const transfer=parseAbiItem('event Transfer(address indexed from,address indexed to,uint256 value)');
const report:unknown[]=[];
const archive={ethereum:process.env.CHAINSTACK_ETHEREUM_RPC_URL,base:process.env.CHAINSTACK_BASE_RPC_URL};
const maxBlocks=100000n, batch=1000n, maxCandidates=40;
const wallet='0x1111111111111111111111111111111111111111';
const sanitize=(e:unknown)=>[archive.ethereum,archive.base].filter((v):v is string=>Boolean(v)).reduce((msg,v)=>msg.replaceAll(v,'[redacted]'),e instanceof Error?e.message.split('\n')[0]:'Verification unavailable').replace(/https?:\/\/\S+/gi,'[RPC]');
async function main(){
 report.push({configuredPrivateEthereum:Boolean(archive.ethereum),configuredPrivateBase:Boolean(archive.base)});
 for(const v of Object.values(archive))if(v)validateChainstackArchiveUrl(v);
 for(const speed of ['SLOW','FAST'] as const)for(const delivery of ['forward','manual'] as const){
  const {plan,quote}=await quoteEurcDirect({source:0,destination:6,amount:'1',wallet,recipient:wallet,speed,delivery});
  const signature=await verifyEurcQuoteSignature(0,quote.signedQuote);
  const expiry=await verifyEurcQuoteDeadline(0,plan.quoteExpiryRaw);
  report.push({status:'reverse-signed-quote',speed,delivery,signature,expiry,fee:plan.nativeFeeWei});
 }
 const registry=await fetchMainnetEurcRegistry(0,6),deployment=registry.deployments.find(d=>d.domainId===0);
 if(!deployment)throw Error('Missing Ethereum EURC deployment');
 const token=getAddress(deployment.tokenAddress),manager=getAddress(deployment.tokenManagerAddress);
 // Search the indexed EURC token movement instead of all Base MessageReceived events.
 // Prefer public discovery; the existing private allowance is a fallback, never a new service.
 const url='https://eth.drpc.org',publicClient=createPublicClient({chain:mainnet,transport:http(url,{timeout:20000,retryCount:0,fetchFn:pacedFetch(url)})});
 const privateClient=archive.ethereum?createPublicClient({chain:mainnet,transport:http(archive.ethereum,{timeout:20000,retryCount:0,fetchFn:pacedFetch(archive.ethereum)})}):undefined;
 const head=(await publicClient.getBlock({blockTag:'finalized'})).number;
 const floor=head>=maxBlocks-1n?head-maxBlocks+1n:0n;
 const seen=new Set<string>();let checked=0,covered=0n,matching=0;
 for(let hi=head;hi>=floor;){
  const lo=hi-batch+1n>floor?hi-batch+1n:floor;
  const args={address:token,event:transfer,args:{to:manager},fromBlock:lo,toBlock:hi,strict:true as const};
  let logs;try{logs=await publicClient.getLogs(args);}catch(e){if(!privateClient)throw e;logs=await privateClient.getLogs(args);}
  covered+=hi-lo+1n;
  for(const log of logs.slice().reverse()){
   const sourceTx=log.transactionHash;if(!sourceTx||seen.has(sourceTx))continue;seen.add(sourceTx);
   try{
    const tx=await publicClient.getTransaction({hash:sourceTx});
    const decoded=decodeCctpxDirectTransfer({from:tx.from,to:tx.to,input:tx.input},'mainnet',0);
    if(decoded.tokenId.toLowerCase()!==mainnetEurcTokenId.toLowerCase()||decoded.destination!==6||decoded.amount!==log.args.value||decoded.sender!==getAddress(log.args.from)||!([1000,2000].includes(decoded.minFinalityThreshold)))continue;
    matching++;
    if(++checked>maxCandidates)throw Error('Candidate budget reached');
    const status=await getEurcDirectForwardStatus(0,sourceTx);
    if(!status.destinationCandidate){report.push({status:'candidate-without-forward-hash',sourceTx,forwardState:status.forwardState});continue;}
    const destinationTx=status.destinationCandidate;
    report.push({status:'candidate',sourceTx,destinationTx});
    const rawIntent=JSON.stringify({route:{asset:'EURC',protocol:'CCTPX',source:0,destination:6,speed:decoded.minFinalityThreshold===1000?'FAST':'SLOW'},review:{wallet:decoded.sender,recipient:decoded.recipient,amount:formatUnits(decoded.amount,6),source:0,destination:6}});
    try{
     const proof=await inspectEurcSettlementWithPeers({id:'public-reverse-fixture',state:'recovery-required',sourceTx,destinationTx},rawIntent,settlementReceiptClients(0,archive),settlementReceiptClients(6,archive));
     report.push({status:'authenticated-historical-settlement',proof,sourceTx,destinationTx,covered:String(covered)});
     return;
    }catch(e){report.push({status:'candidate-proof-blocked',sourceTx,destinationTx,reason:sanitize(e)});}
   }catch(e){if(checked>maxCandidates)throw e;/* Nonmatching discovery candidates are not evidence. */}
  }
  if(covered%10000n===0n)console.log('Indexed Ethereum discovery coverage: '+covered+' blocks; matching direct candidates: '+matching);
  if(lo===floor)break;hi=lo-1n;
 }
 report.push({status:'discovery-coverage',blocks:String(covered),matching,checked});
 throw Error('No fully authenticated reverse EURC settlement in bounded indexed source scan');
}
main().catch(e=>{report.push({status:'blocked',reason:sanitize(e)});process.exitCode=1;}).finally(()=>{const json=JSON.stringify({executionAuthorized:false,report},(_,v)=>typeof v==='bigint'?v.toString():v,2);console.log(json);writeFileSync('eurc-reverse-settlement-evidence.json',json);});
