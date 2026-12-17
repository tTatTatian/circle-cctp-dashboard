import type {PublicClient} from 'viem';
import {inspectCanonicalSourceMessage} from './sourceReceipt';
import {inspectDestinationDeliveryBinding} from './destinationBinding';
import {inspectEurcDestination} from './cctpxDestinationEvidence';
export async function inspectCctpxDelivery(sourceClient:PublicClient,destinationClient:PublicClient,input:{
 source:Parameters<typeof inspectCanonicalSourceMessage>[1];
 destination:Omit<Parameters<typeof inspectDestinationDeliveryBinding>[1],'message'>;
 tokenDelivery:Pick<Parameters<typeof inspectEurcDestination>[1],'token'|'recipient'|'expectedAmount'>;
}){
 const source=await inspectCanonicalSourceMessage(sourceClient,input.source);
 const destination=await inspectDestinationDeliveryBinding(destinationClient,{...input.destination,message:input.source.attestedMessage});
 const delivery=await inspectEurcDestination(destinationClient,{chainId:input.destination.chainId,hash:input.destination.hash,...input.tokenDelivery});
 const receipt=await destinationClient.getTransactionReceipt({hash:input.destination.hash});
 if(receipt.blockHash!==delivery.blockHash||receipt.blockNumber!==destination.blockNumber||(await destinationClient.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Destination evidence changed');
 return {source,destination,delivery,finalityCandidate:source.finalityVerified&&destination.finalityVerified&&delivery.finalityVerified,completionAuthorized:false as const,retryAuthorized:false as const};
}
// Candidate only: CCTPx hook semantics, attestation authenticity, expected
// EURC amount and contract identities must be independently established.
