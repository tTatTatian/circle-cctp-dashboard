import type {JournalStorage} from './journal';
import type {Hex} from 'viem';
type Block={number:bigint;hash:Hex;timestamp:bigint};
type Log={transactionHash:Hex};
type Reader={block:(n:bigint)=>Promise<Block>;logs:(from:bigint,to:bigint)=>Promise<readonly Log[]>};
const validHash=(v:unknown):v is Hex=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const min=(a:bigint,b:bigint)=>a<b?a:b;
export const scanChunkSize=1000n;
export const scanChunkBudget=4;
// Checkpoints only suppress repeated reads; no checkpoint, log or cursor authorizes
// delivery. The caller must independently verify the complete canonical receipt.
export async function scanNonceReceipt(storage:JournalStorage,id:string,identity:string,timestamp:bigint,head:{latest:bigint;finalized:bigint},reader:Reader,environment:'testnet'|'mainnet'='testnet'){
 if(head.finalized<0n||head.latest<head.finalized||head.latest>=2n**32n||timestamp<0n)throw Error('Invalid scan range');
 const key='circle-'+environment+'-nonce-scan:'+id;
 let start:bigint|undefined;
 try{
  const saved=JSON.parse(storage.getItem(key)??'null');
  if(saved?.identity===identity&&typeof saved.block==='string'&&/^\d{1,10}$/.test(saved.block)&&validHash(saved.hash)){
   const checkpoint=BigInt(saved.block);
   if(checkpoint<=head.finalized&&(await reader.block(checkpoint)).hash.toLowerCase()===saved.hash.toLowerCase())start=checkpoint+1n;
  }
 }catch{/* Invalid or unavailable checkpoint: re-locate from source time. */}
 if(start===undefined){
  let lo=0n,hi=head.latest;
  const target=timestamp>120n?timestamp-120n:0n;
  while(lo<hi){const mid=(lo+hi)/2n;if((await reader.block(mid)).timestamp<target)lo=mid+1n;else hi=mid;}
  start=lo;
 }
 for(let i=0;i<scanChunkBudget&&start<=head.latest;i++){
  // Never checkpoint an unfinalized range. Reinspect it after any reorg.
  const end=min(start+scanChunkSize-1n,start<=head.finalized?head.finalized:head.latest);
  const logs=await reader.logs(start,end);
  if(logs.length>1)throw Error('Ambiguous destination nonce');
  if(logs.length===1){
   if(!validHash(logs[0].transactionHash))throw Error('Invalid destination log hash');
   return {hash:logs[0].transactionHash,nextBlock:start};
  }
  if(end<=head.finalized){
   const block=await reader.block(end);
   if(block.number!==end||!validHash(block.hash))throw Error('Invalid finalized scan checkpoint');
   storage.setItem(key,JSON.stringify({identity,block:end.toString(),hash:block.hash}));
  }
  start=end+1n;
 }
 return {hash:undefined,nextBlock:start};
}
