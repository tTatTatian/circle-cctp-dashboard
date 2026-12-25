import {createPublicClient,http,type PublicClient,type Hex} from 'viem';
import {base,mainnet} from 'viem/chains';
import {inspectCctpxDestinationWithFallback} from './cctpxDestinationReceipt';

const queues=new Map<string,Promise<unknown>>();
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
export function pacedFetch(url:string):typeof fetch{
 return (input,init)=>{
 const previous=queues.get(url)??Promise.resolve();
 const task=previous.catch(()=>{}).then(async()=>{
 for(let attempt=0;attempt<4;attempt++){
 await sleep(attempt===0?(url.includes('drpc.org')?900:350):Math.min(12000,3000*2**(attempt-1)));
 const response=await fetch(input,init);
 if(response.status!==429||attempt===3)return response;
 await response.body?.cancel();
 }
 throw Error('RPC retry exhausted');
 });
 const tail=task.then(()=>{},()=>{});
 queues.set(url,tail);
 void tail.then(()=>{if(queues.get(url)===tail)queues.delete(url);});
 return task;
 };
}
export function destinationReceiptClients(domain:number):{chainId:number;clients:PublicClient[]}{
 const config=domain===0?{chain:mainnet,urls:['https://ethereum-rpc.publicnode.com','https://eth.drpc.org']}:domain===6?{chain:base,urls:['https://base-rpc.publicnode.com','https://base.drpc.org']}:null;
 if(!config)throw new Error('Destination RPC domain not configured');
 return {chainId:config.chain.id,clients:config.urls.map(url=>createPublicClient({transport:http(url,{timeout:45000,retryCount:0,fetchFn:pacedFetch(url)})}))};
}
export function destinationReceiptObservationClients(domain:number):{chainId:number;clients:PublicClient[]}{
 const original=destinationReceiptClients(domain);
 const urls=domain===0?['https://eth-mainnet.g.alchemy.com/public','https://mainnet.gateway.tenderly.co']:['https://base-mainnet.g.alchemy.com/public','https://base.gateway.tenderly.co'];
 // These additional endpoints are receipt-only observations, not historical trace peers.
 return {...original,clients:[...original.clients,...urls.map(url=>createPublicClient({transport:http(url,{timeout:15000,retryCount:0,fetchFn:pacedFetch(url)})}))]};
}
export async function inspectConfiguredDestinationReceipt(domain:number,hash:Hex){
 const {chainId,clients}=destinationReceiptObservationClients(domain);
 return inspectCctpxDestinationWithFallback(clients,{chainId,hash});
}
// Public RPC observations are read-only and never authorize settlement or retry.

// Optional user-owned archive endpoint, supplied for one verification only.
// No credentials are persisted, printed, added to the public bundle, or used by the scanner.
export type EurcArchiveSession={ethereum?:string;base?:string};
export function validateChainstackArchiveUrl(value:string){
 const trimmed=value.trim();let parsed:URL;
 try{parsed=new URL(trimmed);}catch{throw Error('Enter a valid Chainstack HTTPS archive endpoint');}
 if(parsed.protocol!=='https:'||!/(^|\.)(chainstack|chainstacklabs)\.com$/i.test(parsed.hostname)||parsed.username||parsed.password||parsed.hash||!parsed.pathname||parsed.pathname==='/')throw Error('Enter a private Chainstack HTTPS RPC URL');
 return trimmed;
}
export function settlementReceiptClients(domain:number,archive?:EurcArchiveSession):{chainId:number;clients:PublicClient[]}{
 const fallback=destinationReceiptClients(domain);
 const value=domain===0?archive?.ethereum:archive?.base;
 if(!value?.trim())return fallback;
 const url=validateChainstackArchiveUrl(value);
 const chainId=domain===0?1:8453;
 // The second independent operator is dRPC, never another URL for the same Chainstack node.
 return {chainId,clients:[fallback.clients[1],createPublicClient({transport:http(url,{timeout:20000,retryCount:0,fetchFn:pacedFetch(url)})})]};
}
export function safeArchiveError(error:unknown,archive?:EurcArchiveSession){
 // viem errors may include full private URLs, so never expose a raw message if an archive endpoint was supplied.
 if(archive?.ethereum?.trim()||archive?.base?.trim()){
  const message=error instanceof Error?error.message.split('\n')[0]:'verification unavailable';
  const sanitized=message.replace(/https?:\/\/\S+/gi,'[private RPC]').replace(/\bBearer\s+\S+/gi,'[redacted]');
  // If a provider returned other details, omit them entirely.
  if(/private RPC|RPC|HTTP|fetch|request|invalid|timeout|rate limit|not be found/i.test(sanitized))return Error('Private archive or independent RPC verification unavailable. Check chain, archive tracing, CORS and the original receipt; no settlement recorded.');
  return Error('EURC archive settlement verification did not pass; preserve original hashes and retry only verification.');
 }
 return error instanceof Error?error:Error('EURC settlement verification unavailable');
}
