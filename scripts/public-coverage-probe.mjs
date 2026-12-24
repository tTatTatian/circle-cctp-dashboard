import * as sdk from '@circle-fin/bridge-kit';
import {writeFileSync} from 'node:fs';
const metadata=Object.values(sdk).filter(v=>v&&typeof v==='object'&&v.type==='evm'&&v.isTestnet===false&&v.cctp&&typeof v.cctp.domain==='number').map(v=>({domain:v.cctp.domain,chain:v.chain,chainId:v.chainId,usdcAddress:v.usdcAddress,rpcEndpoints:v.rpcEndpoints,cctp:v.cctp}));
console.log('SDK candidates',JSON.stringify(metadata));
const rows=[];
const configs=[
 {name:'SolidRPC Base',url:'https://rpc.solidrpc.io/public/evm/8453',chain:'0x2105',hash:'0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6',tracer:'callTracer'},
 {name:'SolidRPC Ethereum',url:'https://rpc.solidrpc.io/public/evm/1',chain:'0x1',hash:'0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944',tracer:'prestateTracer'},
 {name:'BlockPI Base',url:'https://base.public.blockpi.network/v1/rpc/public',chain:'0x2105',hash:'0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6',tracer:'callTracer'},
 {name:'BlockPI Ethereum',url:'https://ethereum.public.blockpi.network/v1/rpc/public',chain:'0x1',hash:'0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944',tracer:'prestateTracer'}
];
async function rpc(url,method,params){
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('HTTP '+response.status);
 const value=await response.json();if(value.error)throw Error('RPC '+value.error.code+' '+String(value.error.message).slice(0,200));return value.result;
}
for(const c of configs){
 const row={provider:c.name,authorization:false};
 try{
  row.chainMatched=await rpc(c.url,'eth_chainId',[])===c.chain;
  if(!row.chainMatched)throw Error('Chain mismatch');
  const receipt=await rpc(c.url,'eth_getTransactionReceipt',[c.hash]);row.blockHash=receipt?.blockHash;
  if(!receipt||receipt.transactionHash.toLowerCase()!==c.hash)throw Error('Historical receipt unavailable');
  const trace=await rpc(c.url,'debug_traceTransaction',[c.hash,{tracer:c.tracer,timeout:'10s'}]);row.trace=trace&&typeof trace==='object'?'candidate':'unavailable';
  if(c.tracer==='prestateTracer'){
   const diff=await rpc(c.url,'debug_traceTransaction',[c.hash,{tracer:'prestateTracer',tracerConfig:{diffMode:true},timeout:'10s'}]);row.diff=diff?.pre&&diff?.post?'candidate':'unavailable';
  }
 }catch(e){row.error=String(e.message).slice(0,240);}
 rows.push(row);
}
console.log('Public historical evidence',JSON.stringify(rows));writeFileSync('public-coverage.json',JSON.stringify({metadata,rows,authorization:false},null,2));
