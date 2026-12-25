import {createPublicClient,http,decodeFunctionData,parseAbi,parseAbiItem,formatUnits,getAddress,type Hex,type PublicClient} from 'viem';
import {base,mainnet} from 'viem/chains';
import {documentedMainnetContracts} from '../src/protocol/trustedContracts';
import {decodeCctpxMessageBody} from '../src/protocol/cctpxMessage';
import {inspectCctpxMessageIdentity} from '../src/protocol/cctpxMessageIdentity';
import {mainnetEurcTokenId} from '../src/protocol/cctpxRegistry';
import {cctpxServiceAddresses} from '../src/protocol/cctpxDecoder';
import {inspectEurcSettlementWithPeers} from '../src/protocol/cctpxAuthenticatedSettlement';
import {destinationReceiptClients,settlementReceiptClients} from '../src/protocol/cctpxDestinationRpc';
import {writeFileSync} from 'node:fs';
const received=parseAbiItem('event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)');
const sent=parseAbiItem('event MessageSent(bytes message)');
const receiveAbi=parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']);
const report:unknown[]=[];
const archive={ethereum:process.env.CHAINSTACK_ETHEREUM_RPC_URL,base:process.env.CHAINSTACK_BASE_RPC_URL};
const dclient=createPublicClient({chain:base,transport:http(archive.base||'https://base.drpc.org',{timeout:20000,retryCount:1})});
const sclient=createPublicClient({chain:mainnet,transport:http(archive.ethereum||'https://eth.drpc.org',{timeout:20000,retryCount:1})});
async function findBlockBefore(client:PublicClient,timestamp:bigint){
 const latest=await client.getBlock({blockTag:'finalized'});
 let hi=latest.number,lo=hi>20000n?hi-20000n:0n;
 if((await client.getBlock({blockNumber:lo})).timestamp>timestamp)throw Error('Source timestamp outside bounded discovery window');
 while(lo<hi){const m=(lo+hi+1n)/2n;const b=await client.getBlock({blockNumber:m});if(b.timestamp<=timestamp)lo=m;else hi=m-1n;}
 return lo;
}
async function main(){
 report.push({configuredPrivateEthereum:Boolean(archive.ethereum),configuredPrivateBase:Boolean(archive.base)});
 const destinationTransmitter=getAddress(documentedMainnetContracts(6).messageTransmitter);
 const sourceTransmitter=getAddress(documentedMainnetContracts(0).messageTransmitter);
 report.push({status:'discover-destination'});
 const finalized=await dclient.getBlock({blockTag:'finalized'});
 const bottom=finalized.number>9999n?finalized.number-9999n:0n;
 let candidate:{destinationTx:Hex;message:Hex;body:ReturnType<typeof decodeCctpxMessageBody>;time:bigint}|undefined;
 for(let hi=finalized.number;hi>=bottom;){
  const lo=hi-499n>bottom?hi-499n:bottom;
  const logs=await dclient.getLogs({address:destinationTransmitter,event:received,fromBlock:lo,toBlock:hi,strict:true});
  for(const log of logs.slice().reverse()){
   if(log.args.sourceDomain!==0||!log.transactionHash||!log.blockNumber||log.args.messageBody?.length!==388)continue;
   try{
    const body=decodeCctpxMessageBody(log.args.messageBody);
    if(body.tokenId.toLowerCase()!==mainnetEurcTokenId.toLowerCase()||body.feeExecuted!==0n||body.expirationBlock!==0n)continue;
    const tx=await dclient.getTransaction({hash:log.transactionHash});
    if(tx.to?.toLowerCase()!==destinationTransmitter.toLowerCase())continue;
    const {args:[message]}=decodeFunctionData({abi:receiveAbi,data:tx.input});
    if(message.slice(298).toLowerCase()!==log.args.messageBody.slice(2).toLowerCase())continue;
    const block=await dclient.getBlock({blockNumber:log.blockNumber});
    candidate={destinationTx:log.transactionHash,message,body,time:block.timestamp};break;
   }catch{/* nonmatching public candidate */}
  }
  if(candidate||lo===bottom)break;hi=lo-1n;
 }
 if(!candidate)throw Error('No eligible Ethereum-to-Base EURC destination receipt in 10,000 finalized blocks');
 report.push({status:'destination-candidate',hash:candidate.destinationTx});
 report.push({status:'discover-source'});
 const upper=await findBlockBefore(sclient,candidate.time),floor=upper>1199n?upper-1199n:0n;
 const candidates:Hex[]=[];
 for(let hi=upper;hi>=floor;){
  const lo=hi-299n>floor?hi-299n:floor;
  const logs=await sclient.getLogs({address:sourceTransmitter,event:sent,fromBlock:lo,toBlock:hi,strict:true});
  for(const log of logs){if(!log.transactionHash||log.args.message?.length!==684)continue;try{inspectCctpxMessageIdentity(log.args.message,candidate.message);const tx=await sclient.getTransaction({hash:log.transactionHash});if(tx.to?.toLowerCase()===cctpxServiceAddresses.mainnet.toLowerCase()&&tx.from.toLowerCase()===candidate.body.sourceAddress.toLowerCase())candidates.push(log.transactionHash);}catch{/* nonmatching candidate */}}
  if(lo===floor)break;hi=lo-1n;
 }
 const unique=[...new Set(candidates)];
 if(unique.length!==1)throw Error('No unique direct Ethereum EURC source in the bounded historical window');
 const sourceTx=unique[0],destinationTx=candidate.destinationTx;
 const threshold=Number.parseInt(candidate.message.slice(282,290),16);
 if(![1000,2000].includes(threshold))throw Error('Unsupported source speed');
 const rawIntent=JSON.stringify({route:{asset:'EURC',protocol:'CCTPX',source:0,destination:6,speed:threshold===1000?'FAST':'SLOW'},review:{wallet:candidate.body.sourceAddress,recipient:candidate.body.destinationAddress,amount:formatUnits(candidate.body.amount,6),source:0,destination:6}});
 report.push({status:'source-candidate',hash:sourceTx});
 const proof=await inspectEurcSettlementWithPeers({id:'public-reverse-fixture',state:'recovery-required',sourceTx,destinationTx},rawIntent,settlementReceiptClients(0,archive),settlementReceiptClients(6,archive));
 report.push({status:'authenticated-historical-settlement',proof,sourceTx,destinationTx});
}
main().catch(e=>{report.push({status:'blocked',reason:e instanceof Error?[archive.ethereum,archive.base].filter((v):v is string=>Boolean(v)).reduce((msg,v)=>msg.replaceAll(v,'[redacted]'),e.message.split('\n')[0]):'Verification unavailable'});process.exitCode=1;}).finally(()=>{const json=JSON.stringify({executionAuthorized:false,report},(_,v)=>typeof v==='bigint'?v.toString():v,2);console.log(json);writeFileSync('eurc-reverse-settlement-evidence.json',json);});
