import {getAddress,type PublicClient,type Hex} from 'viem';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import {inspectCanonicalCctpxIntent} from './cctpxCanonicalIntent';
import {inspectCctpxAttestation} from './cctpxAttestationEvidence';
import {inspectCctpxDelivery} from './cctpxDeliveryBinding';
import {documentedMainnetContracts} from './trustedContracts';
import type {EurcIntent} from './cctpxIntentBinding';
const chains:Readonly<Partial<Record<number,number>>>={0:1,1:43114,6:8453,14:480,21:57073};
export async function inspectCctpxSettlement(sourceClient:PublicClient,destinationClient:PublicClient,input:{intent:EurcIntent;sourceTx:Hex;destinationTx:Hex;message:Hex;attestation:Hex;expectedDelivery:bigint}){
 const {source,destination}=input.intent;
 const sourceChain=chains[source],destinationChain=chains[destination];
 if(!sourceChain||!destinationChain||source===destination)throw new Error('Unverified chain mapping');
 const registry=await fetchMainnetEurcRegistry(source,destination);
 const sourceTransmitter=documentedMainnetContracts(source).messageTransmitter;
 const destinationTransmitter=documentedMainnetContracts(destination).messageTransmitter;
 const original=await inspectCanonicalCctpxIntent(sourceClient,{hash:input.sourceTx,chainId:sourceChain,environment:'mainnet',intent:input.intent,registry,transmitter:sourceTransmitter});
 const attestation=await inspectCctpxAttestation(destinationClient,{chainId:destinationChain,sourceDomain:source,destinationDomain:destination,transmitter:destinationTransmitter,message:input.message,attestation:input.attestation});
 if(input.expectedDelivery<=0n||input.expectedDelivery>original.decoded.amount)throw new Error('Invalid candidate delivery amount');
 const binding=await inspectCctpxDelivery(sourceClient,destinationClient,{source:{chainId:sourceChain,hash:input.sourceTx,transmitter:sourceTransmitter,attestedMessage:input.message},destination:{chainId:destinationChain,hash:input.destinationTx,transmitter:destinationTransmitter},tokenDelivery:{token:getAddress(registry.deployments[1].tokenAddress),recipient:getAddress(input.intent.recipient),expectedAmount:input.expectedDelivery}});
 return {original,attestation,binding,finalizedCandidate:binding.finalityCandidate&&attestation.nonceEvidence.consumed,completionAuthorized:false as const,retryAuthorized:false as const};
}
// Expected delivery is a candidate input, not an authenticated quote.
// No journal advancement until hook semantics and contract identity are verified.
