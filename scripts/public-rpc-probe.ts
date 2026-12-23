import {createPublicClient,http,type Hex} from 'viem';
import {writeFileSync} from 'node:fs';
import {inspectHistoricalAttestation} from '../src/protocol/cctpxHistoricalAttestation';
import {decodeFunctionData,parseAbi} from 'viem';
const source='0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6' as Hex;
const dest='0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944' as Hex;
const endpoints=[{name:'PublicNode Base',url:'https://base-rpc.publicnode.com',domain:6,chainId:8453,hash:source},{name:'NodeFlare Base',url:'https://rpc.nodeflare.app/base/public',domain:6,chainId:8453,hash:source},{name:'PublicNode Ethereum',url:'https://ethereum-rpc.publicnode.com',domain:0,chainId:1,hash:dest},{name:'NodeFlare Ethereum',url:'https://rpc.nodeflare.app/eth/public',domain:0,chainId:1,hash:dest}];
const observations=await Promise.all(endpoints.map(async p=>{
 const client=createPublicClient({transport:http(p.url,{timeout:15000,retryCount:0})});
 const report:Record<string,unknown>={provider:p.name,authorization:false};
 try{
  report.chainMatched=await client.getChainId()===p.chainId;
  const receipt=await client.getTransactionReceipt({hash:p.hash});
  report.blockHash=receipt.blockHash;
  report.finalized=(await client.getBlock({blockTag:'finalized'})).number>=receipt.blockNumber;
  if(p.domain===6){const result=await client.request({method:'debug_traceTransaction',params:[p.hash,{tracer:'callTracer',timeout:'10s'}]} as never);report.callTraceAvailable=!!result;}
  else{
   const tx=await client.getTransaction({hash:p.hash});
   const {args:[message,attestation]}=decodeFunctionData({abi:parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']),data:tx.input});
   const proof=await inspectHistoricalAttestation(client,{hash:p.hash,domain:p.domain,chainId:p.chainId,message,attestation});
   report.prestateMatched=proof.transactionPrestateMatched;
  }
 }catch(e){report.error=e instanceof Error?e.message.split('\n')[0]:String(e);}
 return report;
}));
writeFileSync('public-rpc-evidence.json',JSON.stringify(observations,null,2));console.log(JSON.stringify(observations));
