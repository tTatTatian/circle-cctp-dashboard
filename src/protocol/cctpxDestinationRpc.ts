import {createPublicClient,http,type PublicClient,type Hex} from 'viem';
import {base,mainnet} from 'viem/chains';
import {inspectCctpxDestinationWithFallback} from './cctpxDestinationReceipt';

const queues=new Map<string,Promise<unknown>>();
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
function pacedFetch(url:string):typeof fetch{
 return (input,init)=>{
 const previous=queues.get(url)??Promise.resolve();
 const task=previous.catch(()=>{}).then(async()=>{
 for(let attempt=0;attempt<3;attempt++){
 await sleep(attempt===0?350:attempt*2500);
 const response=await fetch(input,init);
 if(response.status!==429||attempt===2)return response;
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
 return {chainId:config.chain.id,clients:config.urls.map(url=>createPublicClient({transport:http(url,{timeout:30000,retryCount:0,fetchFn:pacedFetch(url)})}))};
}
export async function inspectConfiguredDestinationReceipt(domain:number,hash:Hex){
 const {chainId,clients}=destinationReceiptClients(domain);
 // Prefer dRPC for Ethereum historical inspection; retain both observations.
 return inspectCctpxDestinationWithFallback(domain===0?[...clients].reverse():clients,{chainId,hash});
}
// Public RPC observations are read-only and never authorize settlement or retry.
