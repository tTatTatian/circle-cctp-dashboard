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
