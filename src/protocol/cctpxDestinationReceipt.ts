import type {PublicClient,Hex} from 'viem';

// Receipt finality is necessary but not sufficient for EURC settlement.
export async function inspectCctpxDestinationReceipt(client:PublicClient,input:{hash:Hex;chainId:number}){
 if(!/^0x[0-9a-fA-F]{64}$/.test(input.hash))throw new Error('Invalid destination hash');
 if(await client.getChainId()!==input.chainId)throw new Error('Wrong destination chain');
 const receipt=await client.getTransactionReceipt({hash:input.hash});
 if(receipt.transactionHash.toLowerCase()!==input.hash.toLowerCase()||receipt.status!=='success')throw new Error('Unsuccessful or mismatched destination receipt');
 const block=await client.getBlock({blockNumber:receipt.blockNumber});
 if(block.hash!==receipt.blockHash)throw new Error('Noncanonical destination receipt');
 const finalized=await client.getBlock({blockTag:'finalized'});
 if(finalized.number===null||receipt.blockNumber>finalized.number)throw new Error('Destination receipt not finalized');
 if(await client.getChainId()!==input.chainId)throw new Error('Destination chain changed');
 if((await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Destination canonical block changed');
 return {destinationTx:receipt.transactionHash,blockHash:receipt.blockHash,chainId:input.chainId,receiptFinalized:true as const,messageMatched:false as const,settlementVerified:false as const,retryAuthorized:false as const};
}

 // Independently configured read-only clients for the same destination chain.
 // Missing receipts and RPC failures are inconclusive, never proof of absence.
 export async function inspectCctpxDestinationWithFallback(clients:readonly PublicClient[],input:{hash:Hex;chainId:number}){
 if(!/^0x[0-9a-fA-F]{64}$/.test(input.hash))throw new Error('Invalid destination hash');
 if(!Number.isSafeInteger(input.chainId)||input.chainId<=0)throw new Error('Invalid destination chain');
 if(!clients.length)throw new Error('No destination RPC configured');
 const results=await Promise.allSettled(clients.map(client=>inspectCctpxDestinationReceipt(client,input)));
 const observations=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
 const unresolved=results.length-observations.length;
 const first=observations[0];
 if(!first)throw new Error('Destination receipt unresolved across configured RPCs');
 if(observations.some(o=>o.blockHash!==first.blockHash||o.destinationTx.toLowerCase()!==first.destinationTx.toLowerCase()))throw new Error('Conflicting destination receipt observations');
 return {...first,successfulObservations:observations.length,unresolvedObservations:unresolved,settlementVerified:false as const,retryAuthorized:false as const};
 }
