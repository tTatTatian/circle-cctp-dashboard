import {createPublicClient,http,type PublicClient,type Hex} from 'viem';
import {base,mainnet} from 'viem/chains';
import {inspectCctpxDestinationWithFallback} from './cctpxDestinationReceipt';

export function destinationReceiptClients(domain:number):{chainId:number;clients:PublicClient[]}{
 const config=domain===0?{chain:mainnet,urls:['https://ethereum-rpc.publicnode.com','https://eth.drpc.org']}:domain===6?{chain:base,urls:['https://base-rpc.publicnode.com','https://base.drpc.org']}:null;
 if(!config)throw new Error('Destination RPC domain not configured');
 return {chainId:config.chain.id,clients:config.urls.map(url=>createPublicClient({transport:http(url,{timeout:10000,retryCount:0})}))};
}
export async function inspectConfiguredDestinationReceipt(domain:number,hash:Hex){
 const {chainId,clients}=destinationReceiptClients(domain);
 // Prefer dRPC for Ethereum historical inspection; retain both observations.
 return inspectCctpxDestinationWithFallback(domain===0?[...clients].reverse():clients,{chainId,hash});
}
// Public RPC observations are read-only and never authorize settlement or retry.
