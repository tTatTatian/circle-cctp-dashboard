import {createPublicClient,http,type Hex,decodeFunctionData,parseAbi,formatUnits} from 'viem';
import {mainnet,base} from 'viem/chains';
import {decodeCctpxMessageBody} from '../src/protocol/cctpxMessage';
import {inspectHistoricalAttestation} from '../src/protocol/cctpxHistoricalAttestation';
import {inspectCctpxDestinationReceipt} from '../src/protocol/cctpxDestinationReceipt';
import {inspectEurcSettlementWithPeers} from '../src/protocol/cctpxAuthenticatedSettlement';
import {destinationReceiptClients,pacedFetch} from '../src/protocol/cctpxDestinationRpc';
import {writeFileSync} from 'node:fs';
const sourceTx='0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6' as Hex;
const destinationTx='0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944' as Hex;
const urls=['https://eth.drpc.org','https://ethereum-rpc.publicnode.com','https://eth-mainnet.g.alchemy.com/public','https://mainnet.gateway.tenderly.co','https://eth.llamarpc.com','https://ethereum.blockpi.network/v1/rpc/public','https://1rpc.io/eth'];
const abi=parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']);
const report:unknown[]=[];
function privateChainstack(value:string|undefined,label:string){
 if(!value)return undefined;
 let url:URL;try{url=new URL(value);}catch{throw Error('Invalid '+label+' HTTPS Chainstack secret');}
 if(url.protocol!=='https:'||!/(^|\.)(chainstack|chainstacklabs)\.com$/i.test(url.hostname))throw Error('Invalid '+label+' HTTPS Chainstack secret');
 return value;
}
const ethereumArchive=privateChainstack(process.env.CHAINSTACK_ETHEREUM_RPC_URL,'Ethereum');
const baseArchive=privateChainstack(process.env.CHAINSTACK_BASE_RPC_URL,'Base');
if(ethereumArchive)urls.push(ethereumArchive);
async function main(){
 const probes=await Promise.all(urls.map(async url=>{
  const privatePeer=url===ethereumArchive,host=privatePeer?'Chainstack (private Ethereum archive)':new URL(url).hostname,client=createPublicClient({chain:mainnet,transport:http(url,{timeout:16000,retryCount:0,fetchFn:pacedFetch(url)})});
  try{
   const receipt=await inspectCctpxDestinationReceipt(client,{hash:destinationTx,chainId:1});
   const tx=await client.getTransaction({hash:destinationTx});
   if(tx.blockHash!==receipt.blockHash)throw Error('Receipt block mismatch');
   const {args:[message,attestation]}=decodeFunctionData({abi,data:tx.input});
   const h=await inspectHistoricalAttestation(client,{hash:destinationTx,chainId:1,domain:0,message,attestation});
   const complete=h.transactionPrestateMatched&&h.transactionIndexMatched&&h.configurationPrestate.status==='candidate'&&h.nonceStorage.status==='candidate'&&h.traceEvidence.status==='candidate'&&h.unrecognizedTransmitterEvents===0;
   report.push({host,status:complete?'complete':'incomplete',blockHash:receipt.blockHash,trace:h.traceEvidence.status,config:h.configurationPrestate.status,nonce:h.nonceStorage.status});
   return complete?{host,client,message,attestation}:null;
  }catch(e){report.push({host,status:'unavailable',reason:privatePeer?(e instanceof Error?e.name:'Private RPC error'):e instanceof Error?e.message.split('\n')[0]:String(e)});return null;}
 }));
 const complete=probes.flatMap(x=>x?[x]:[]);
 if(complete.length<2)throw Error('Two distinct complete historical destination RPC observations unavailable');
 const [a,b]=complete;
 if(a.message.toLowerCase()!==b.message.toLowerCase()||a.attestation.toLowerCase()!==b.attestation.toLowerCase())throw Error('Historical messages disagree');
 const body=decodeCctpxMessageBody(('0x'+a.message.slice(298)) as Hex);
 const threshold=Number.parseInt(a.message.slice(282,290),16);
 if(threshold!==1000&&threshold!==2000)throw Error('Unknown source speed');
 const review={wallet:body.sourceAddress,recipient:body.destinationAddress,amount:formatUnits(body.amount,6),source:6,destination:0};
 const rawIntent=JSON.stringify({route:{asset:'EURC',protocol:'CCTPX',source:6,destination:0,speed:threshold===1000?'FAST':'SLOW'},review});
 const source=destinationReceiptClients(6);
 if(baseArchive){const privateBase=createPublicClient({chain:base,transport:http(baseArchive,{timeout:20000,retryCount:0})});source.clients=[source.clients[1],privateBase];}
 const proof=await inspectEurcSettlementWithPeers({id:'historical-public-fixture',state:'recovery-required',sourceTx,destinationTx},rawIntent,source,{chainId:1,clients:[a.client,b.client]});
 report.push({status:'authenticated-historical-settlement',hosts:[a.host,b.host],proof});
}
main().catch(e=>{report.push({status:'blocked',reason:e instanceof Error?[ethereumArchive,baseArchive].filter((v):v is string=>Boolean(v)).reduce((msg,v)=>msg.replaceAll(v,'[redacted]'),e.message.split('\n')[0]):String(e)});process.exitCode=1;}).finally(()=>{const json=JSON.stringify({sourceTx,destinationTx,executionAuthorized:false,report},(_,v)=>typeof v==='bigint'?v.toString():v,2);console.log(json);writeFileSync('eurc-settlement-peer-evidence.json',json);});
