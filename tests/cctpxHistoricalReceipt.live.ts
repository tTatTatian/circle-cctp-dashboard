import {destinationReceiptClients} from '../src/protocol/cctpxDestinationRpc';
import {inspectCctpxDestinationReceipt} from '../src/protocol/cctpxDestinationReceipt';
import type {Hex} from 'viem';
const hashes:Hex[]=['0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944','0xcc68c8de0d31b43dc5b0e512b2ca59dd9e656e1845323e8989aa0f0e1b09801a'];
async function main(){
 const {chainId,clients}=destinationReceiptClients(0);
 for(const hash of hashes){
 const results=await Promise.allSettled(clients.map(client=>inspectCctpxDestinationReceipt(client,{hash,chainId})));
 console.log(JSON.stringify({hash,observations:results.map((result,index)=>({provider:index===0?'PublicNode':'dRPC',status:result.status,evidence:result.status==='fulfilled'?result.value:undefined,error:result.status==='rejected'?String(result.reason):undefined})),settlementVerified:false,retryAuthorized:false}));
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
