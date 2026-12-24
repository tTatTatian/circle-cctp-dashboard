import {createPublicClient,http,type PublicClient} from 'viem';
import {documentedUsdcNetwork} from './usdcEvmNetworks';

export type PeerTask<T>={host:string;read:()=>Promise<T>};
export class RpcPeerUnavailable extends Error{
 constructor(message:string){super(message);this.name='RpcPeerUnavailable';}
}
// Only operational failures may be replaced by another independently operated
// host. Never treat a semantic rejection, wrong chain or contract mismatch as a
// successful observation. Inspect viem's nested errors instead of only line one.
function errorDetails(e:unknown){
 const parts:string[]=[];let current:unknown=e;
 for(let i=0;i<6&&current&&typeof current==='object';i++){
  const row=current as {name?:string;message?:string;shortMessage?:string;details?:string;code?:number;cause?:unknown};
  parts.push(String(row.name??''),String(row.shortMessage??''),String(row.details??''),String(row.code??''),String(row.message??''));current=row.cause;
 }
 return parts.join(' ');
}
export function transportUnavailable(e:unknown){
 if(e instanceof RpcPeerUnavailable)return true;
 const details=errorDetails(e);
 // A real execution revert or decoded contract mismatch is not an outage.
 if(/ContractFunctionRevertedError|ExecutionRevertedError|execution reverted|invalid opcode|insufficient funds|nonce too low/i.test(details))return false;
 return /HttpRequestError|RpcRequestError|InvalidRequestRpcError|MethodNotFoundRpcError|TimeoutError|SocketError|AbortError|Failed to fetch|fetch failed|Load failed|NetworkError|network error|timed out|timeout|rate.limit|too many requests|\b429\b|\b502\b|\b503\b|\b504\b|\b403\b|\b401\b|batch.{0,40}(not supported|disabled|limit|invalid)|invalid request|method not found|missing response|invalid JSON|temporarily unavailable|limit exceeded|gateway timeout/i.test(details);
}
function reason(e:unknown){
 const d=errorDetails(e);
 if(/429|rate.limit|too many requests/i.test(d))return 'rate limited';
 if(/timeout|timed out|AbortError/i.test(d))return 'timed out';
 if(/403|401/i.test(d))return 'access denied';
 if(/fetch|network/i.test(d))return 'network/CORS unavailable';
 return 'RPC transport unavailable';
}
// Select two *complete* successful observations, not two healthy chain-ID
// pings. None of the tasks can sign or broadcast. Late reads cannot change a
// resolved pair. A semantic failure observed before completion blocks the pair.
export async function firstTwoIndependent<T>(tasks:readonly PeerTask<T>[],label:string,deadlineMs=18000):Promise<[T,T]>{
 if(tasks.length<2||new Set(tasks.map(t=>t.host)).size!==tasks.length)throw Error(label+': two independent RPC hosts required');
 return new Promise((resolve,reject)=>{
  const successes:T[]=[],failures:string[]=[];let pending=tasks.length,done=false;
  const finish=(err?:Error)=>{if(done)return;done=true;clearTimeout(timer);if(err)reject(err);else resolve([successes[0],successes[1]]);};
  const timer=setTimeout(()=>finish(Error(label+': two independent RPC observations not available within '+Math.round(deadlineMs/1000)+'s'+(failures.length?' ('+failures.join('; ')+')':'' )+'. No new wallet request submitted. Retry.')),deadlineMs);
  for(const task of tasks)void Promise.resolve().then(task.read).then(value=>{
   if(done)return;pending--;successes.push(value);if(successes.length===2)finish();
  },e=>{
   if(done)return;pending--;
   if(!transportUnavailable(e)){const message=e instanceof Error?e.message.split('\n')[0]:'verification rejected';finish(Error(label+' / '+task.host+': '+message));return;}
   failures.push(task.host+': '+reason(e));
   if(successes.length+pending<2)finish(Error(label+': independent RPC quorum unavailable ('+failures.join('; ')+'). No transaction authorized. Retry.'));
  });
 });
}
function client(url:string,batch:boolean):PublicClient{
 return createPublicClient({transport:http(url,{batch:batch?{batchSize:8,wait:4}:false,timeout:8000,retryCount:0})});
}
const extras:Record<number,readonly string[]>={0:['https://eth-mainnet.g.alchemy.com/public'],6:['https://base-mainnet.g.alchemy.com/public'],1:['https://avalanche-c-chain-rpc.publicnode.com','https://avalanche.drpc.org'],2:['https://optimism-rpc.publicnode.com','https://optimism.drpc.org'],3:['https://arbitrum-one-rpc.publicnode.com','https://arbitrum.drpc.org'],7:['https://polygon-bor-rpc.publicnode.com']};
export async function independentRead<T>(domain:number,purpose:string,read:(client:PublicClient)=>Promise<T>,deadlineMs=18000):Promise<[T,T]>{
 const n=documentedUsdcNetwork(domain);
 const urls=[...new Map([...n.urls,...(extras[domain]??[])].map(url=>[new URL(url).hostname,url])).values()];
 return firstTwoIndependent(urls.map(url=>({host:new URL(url).hostname,read:async()=>{
  async function attempt(batched:boolean){const c=client(url,batched);if(await c.getChainId()!==n.chainId)throw Error('Chain ID mismatch');return read(c);}
  // Batch transport is a network optimization, never a substitute for the
  // individual calls. If a provider rejects batching use its single-call mode
  // on the same host; that host still contributes at most one observation.
  try{return await attempt(true);}
  catch(e){if(!transportUnavailable(e))throw e;
   const details=errorDetails(e);
   if(/batch|invalid JSON|missing response|invalid request|invalid params|method not found|\b400\b|\b413\b/i.test(details))return attempt(false);
   throw e;
  }
 }})),n.chain+' '+purpose,deadlineMs);
}
