import {getAddress,type PublicClient,type Hex} from 'viem';
import {decodeCctpxMessageBody} from './cctpxMessage';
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
 const body=decodeCctpxMessageBody(('0x'+input.message.slice(298)) as Hex);
 if(body.tokenId.toLowerCase()!==registry.tokenId.toLowerCase()||body.amount!==original.decoded.amount||body.sourceAddress!==getAddress(input.intent.wallet)||body.destinationAddress!==getAddress(input.intent.recipient))throw new Error('Attested EURC intent mismatch');
 if(body.feeExecuted!==0n||input.expectedDelivery!==body.amount||body.amount<=0n)throw new Error('Only zero executed fee candidate delivery supported');
 const binding=await inspectCctpxDelivery(sourceClient,destinationClient,{source:{chainId:sourceChain,hash:input.sourceTx,transmitter:sourceTransmitter,attestedMessage:input.message},destination:{chainId:destinationChain,hash:input.destinationTx,transmitter:destinationTransmitter},tokenDelivery:{token:getAddress(registry.deployments[1].tokenAddress),recipient:getAddress(input.intent.recipient),expectedAmount:input.expectedDelivery}});
 return {original,attestation,body,binding,finalizedCandidate:binding.finalityCandidate&&attestation.nonceEvidence.consumed,completionAuthorized:false as const,retryAuthorized:false as const};
}
// Expected delivery is a candidate input, not an authenticated quote.
// No journal advancement until hook semantics and contract identity are verified.
