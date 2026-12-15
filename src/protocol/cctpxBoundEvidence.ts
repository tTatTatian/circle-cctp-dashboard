import {type PublicClient} from 'viem';
import {inspectCctpxSourceCandidates} from './cctpxSourceEvidence';
import {matchEurcIntent,type EurcIntent,type DecodedTransfer} from './cctpxIntentBinding';
type SourceInput=Parameters<typeof inspectCctpxSourceCandidates>[1];
export async function inspectBoundEurcEvidence(client:PublicClient,input:SourceInput,intent:EurcIntent,registry:{tokenId:string;decimals:number},decode:(receipt:Awaited<ReturnType<PublicClient['getTransactionReceipt']>>)=>DecodedTransfer){
 const source=await inspectCctpxSourceCandidates(client,input);
 if(!source.candidate)throw new Error('No unique source transfer');
 const receipt=await client.getTransactionReceipt({hash:source.candidate});
 if(receipt.status!=='success'||receipt.transactionHash.toLowerCase()!==source.candidate.toLowerCase()||(await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Source receipt changed');
 if(!matchEurcIntent(intent,decode(receipt),registry))throw new Error('EURC intent mismatch');
 return {sourceTx:source.candidate,blockHash:receipt.blockHash,intentMatched:true as const,retryAuthorized:false as const};
}
// Candidate evidence only: decoder and registry must be supplied by a
// release-verified protocol implementation, not arbitrary user input.
