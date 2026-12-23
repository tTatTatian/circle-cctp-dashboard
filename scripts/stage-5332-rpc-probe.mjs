import {writeFileSync} from 'node:fs';
const fixtures={base:['0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6','0x1f55542d8e73f30e9084528b17a80bb5f3175ad8001045fdb9778ee759712d59'],ethereum:['0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944','0xcc68c8de0d31b43dc5b0e512b2ca59dd9e656e1845323e8989aa0f0e1b09801a']};
const profiles=[['base','Alchemy','https://base-mainnet.g.alchemy.com/public'],['base','dRPC','https://base.drpc.org'],['base','Tenderly','https://base.gateway.tenderly.co'],['ethereum','Alchemy','https://eth-mainnet.g.alchemy.com/public'],['ethereum','dRPC','https://eth.drpc.org'],['ethereum','Tenderly','https://mainnet.gateway.tenderly.co']];
async function rpc(url,method,params){
 try{
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(20000),redirect:'error'});
  if(!response.ok)return {status:'http-'+response.status};
  const json=await response.json();if(json.error)return {status:'rpc-error',code:json.error.code,message:String(json.error.message).slice(0,180)};
  if(json.result==null)return {status:'missing'};
  return {status:'available',result:json.result};
 }catch{return {status:'unavailable'};}
}
const rows=await Promise.all(profiles.map(async ([chain,provider,url])=>{
 const observations=[];
 for(const hash of fixtures[chain]){
  const calls=chain==='base'?[['eth_getTransactionReceipt',[hash]],['debug_traceTransaction',[hash,{tracer:'callTracer',timeout:'10s'}]],['trace_transaction',[hash]]]:[['eth_getTransactionReceipt',[hash]],['debug_traceTransaction',[hash,{tracer:'prestateTracer',tracerConfig:{diffMode:false},timeout:'10s'}]],['debug_traceTransaction',[hash,{tracer:'prestateTracer',tracerConfig:{diffMode:true},timeout:'10s'}]]];
  for(const [method,params] of calls){
   const {result,...status}=await rpc(url,method,params);
   const shape=result==null?undefined:Array.isArray(result)?'array:'+result.length:typeof result==='object'?Object.keys(result):typeof result;
   observations.push({hash,method,variant:params[1]?.tracerConfig?.diffMode,shape,...status,blockHash:method==='eth_getTransactionReceipt'?result?.blockHash:undefined,authorization:false});
  }
 }
 return {chain,provider,observations};
}));
writeFileSync('archive-rpc-probe.json',JSON.stringify(rows,null,2));
console.log(JSON.stringify(rows));
