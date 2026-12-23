import {createPublicClient,http,decodeFunctionData,parseAbi,getAddress,type Hex} from 'viem';
import {writeFileSync} from 'node:fs';
import {inspectHistoricalAttestation} from '../src/protocol/cctpxHistoricalAttestation';
import {decodeCctpxDirectTransfer,cctpxServiceAddresses} from '../src/protocol/cctpxDecoder';
const fixture=[
 {source:'0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6',destination:'0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944'},
 {source:'0x1f55542d8e73f30e9084528b17a80bb5f3175ad8001045fdb9778ee759712d59',destination:'0xcc68c8de0d31b43dc5b0e512b2ca59dd9e656e1845323e8989aa0f0e1b09801a'}
] as const;
const configs=[
 {name:'PublicNode',domain:0,url:'https://ethereum-rpc.publicnode.com'},
 {name:'dRPC',domain:0,url:'https://eth.drpc.org'},
 {name:'Tenderly',domain:0,url:'https://mainnet.gateway.tenderly.co'},
 {name:'PublicNode',domain:6,url:'https://base-rpc.publicnode.com'},
 {name:'dRPC',domain:6,url:'https://base.drpc.org'},
 {name:'Tenderly',domain:6,url:'https://base.gateway.tenderly.co'}
];
const short=(e:unknown)=>e instanceof Error?e.message.split('\n')[0]:String(e);
async function main(){
 const rows=await Promise.all(configs.map(async config=>{
 const client=createPublicClient({transport:http(config.url,{timeout:12000,retryCount:0})});
 const observations=[];
 try{
 const chainId=await client.getChainId();
 if(chainId!==(config.domain===0?1:8453))throw Error('Chain mismatch');
 for(const f of fixture){
 const hash=(config.domain===0?f.destination:f.source) as Hex;
 try{
 const [tx,receipt]=await Promise.all([client.getTransaction({hash}),client.getTransactionReceipt({hash})]);
 if(receipt.status!=='success'||tx.blockHash!==receipt.blockHash)throw Error('Receipt mismatch');
 const row:Record<string,unknown>={hash,blockHash:receipt.blockHash,blockNumber:receipt.blockNumber.toString(),outerFrom:tx.from,outerTo:tx.to};
 if(config.domain===6){
 const result=await client.request({method:'debug_traceTransaction',params:[hash,{tracer:'callTracer',timeout:'10s'}]} as never).then((trace:unknown)=>{
 const calls:unknown[]=[];
 const walk=(node:any,failed=false)=>{if(!node||typeof node!=='object')return;const reverted=failed||Boolean(node.error);if(String(node.to).toLowerCase()===cctpxServiceAddresses.mainnet.toLowerCase()&&node.type==='CALL'&&!reverted){try{const decoded=decodeCctpxDirectTransfer({from:node.from,to:node.to,input:node.input},'mainnet',6);calls.push({from:node.from,to:node.to,selector:node.input.slice(0,10),decoded});}catch(e){calls.push({error:short(e)});}}if(Array.isArray(node.calls))for(const child of node.calls)walk(child,reverted);};walk(trace);
 return {available:true,calls};
 },e=>({available:false,error:short(e)}));
 row.trace=result;
 }else{
 const {args:[message,attestation]}=decodeFunctionData({abi:parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']),data:tx.input});
 row.historical=await inspectHistoricalAttestation(client,{hash,chainId,domain:0,message,attestation}).then(e=>({prestate:e.transactionPrestateMatched,index:e.transactionIndexMatched,blockHash:e.blockHash,nonce:e.nonce,configuration:e.configurationPrestate.status,trace:e.traceEvidence.status,storage:e.nonceStorage.status}),e=>({error:short(e)}));
 }
 observations.push(row);
 }catch(e){observations.push({hash,error:short(e)});}
 }
 }catch(e){observations.push({error:short(e)});}
 return {...config,observations,authorization:false};
 }));
 const json=JSON.stringify(rows,(_k,v)=>typeof v==='bigint'?v.toString():v,2);writeFileSync('rpc-blocker-evidence.json',json);console.log(json);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
