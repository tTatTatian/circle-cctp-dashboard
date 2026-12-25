import type {Hex} from 'viem';

type Bounds={from:bigint;to:bigint};
type StoragePort=Pick<Storage,'getItem'|'setItem'>;
type Options={
 storage:StoragePort;
 cacheKey:string;
 readHead:()=>Promise<bigint>;
 readRange:(from:bigint,to:bigint)=>Promise<readonly Hex[]>;
 onProgress?:(done:number,total:number)=>void;
 signal?:AbortSignal;
 wait?:(ms:number)=>Promise<void>;
};
const validHash=(v:unknown):v is Hex=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const hashList=(xs:readonly Hex[])=>[...new Set(xs.map(h=>h.toLowerCase() as Hex))].slice(0,10000);
const retryable=(error:unknown)=>/rate limited|timed out|not available within|quorum unavailable|timeout/i.test(String(error));

// Only the caller's independently agreed observations may extend coverage.
// Cached hashes are discovery candidates, not authorization or proof of a burn.
export async function scanEurcDiscovery({storage,cacheKey,readHead,readRange,onProgress,signal,wait=(ms)=>new Promise(resolve=>setTimeout(resolve,ms))}:Options){
 let hashes:Hex[]=[];
 let cached:Bounds|undefined;
 try{
  const row=JSON.parse(storage.getItem(cacheKey)??'null');
  if(Array.isArray(row?.hashes))hashes=hashList(row.hashes.filter(validHash));
  if(Array.isArray(row?.hashes)&&row.hashes.every(validHash)&&/^\d+$/.test(row?.from)&&/^\d+$/.test(row?.to)){
   const from=BigInt(row.from),to=BigInt(row.to);
   if(from<=to)cached={from,to};
  }
 }catch{/* Cache is optional; never trust it as receipt evidence. */}
 const check=()=>{if(signal?.aborted)throw Error('Scan cancelled');};
 async function retry<T>(fn:()=>Promise<T>):Promise<T>{
  for(let attempt=0;;attempt++){
   check();
   try{const result=await fn();check();return result;}
   catch(e){check();if(attempt>=2||!retryable(e))throw e;await wait(4000*2**attempt);}
  }
 }
 try{
  const end=await retry(readHead);
  if(end<0n)throw Error('Invalid chain head');
  const requestedStart=end>=1999n?end-1999n:0n;
  let checkpoint=cached&&cached.from<=requestedStart&&cached.to>=requestedStart&&cached.to<=end?cached:undefined;
  const resume=checkpoint&&checkpoint.to>128n?checkpoint.to-128n:0n;
  const start=resume>requestedStart?resume:requestedStart;
  const total=Number(end-start+1n);
  onProgress?.(0,total);
  for(let from=start;from<=end;from+=500n){
   const to=from+499n<end?from+499n:end;
   const fresh=await retry(()=>readRange(from,to));
   if(!fresh.every(validHash))throw Error('Invalid discovery transaction hash');
   hashes=hashList([...fresh,...hashes]);
   checkpoint={from:checkpoint?.from??from,to:checkpoint&&checkpoint.to>to?checkpoint.to:to};
   try{storage.setItem(cacheKey,JSON.stringify({hashes,from:String(checkpoint.from),to:String(checkpoint.to)}));}catch{/* In-memory partial results survive a storage failure. */}
   onProgress?.(Number(to-start+1n),total);
   if(to<end)await wait(750);
  }
  return {hashes,incomplete:false as const};
 }catch(e){return {hashes,incomplete:true as const,reason:e instanceof Error?e.message.split('\n')[0]:'EURC discovery unavailable'};}
}
