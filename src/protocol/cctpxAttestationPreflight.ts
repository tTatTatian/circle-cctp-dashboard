import {type Hex,type PublicClient} from 'viem';
import {extractCandidateAttestedNonce} from './cctpxMessageIdentity';
import {inspectCctpxNonce} from './cctpxNonce';
import {inspectCctpxAttesterMembership} from './cctpxAttesterMembership';

export async function inspectCandidateAttestation(client:PublicClient,input:{source:Hex;message:Hex;attestation:Hex;destinationDomain:number}){
 const bound=extractCandidateAttestedNonce(input.source,input.message);
 if(bound.destinationDomain!==input.destinationDomain)throw new Error('Attestation destination mismatch');
 if(!/^0x(?:[0-9a-fA-F]{130})+$/.test(input.attestation))throw new Error('Invalid attestation signature encoding');
 const membership=await inspectCctpxAttesterMembership(client,{domain:input.destinationDomain,message:input.message,attestation:input.attestation});
 const nonceEvidence=await inspectCctpxNonce(client,input.destinationDomain,bound.nonce);
 if(membership.blockHash!==nonceEvidence.blockHash||membership.blockNumber!==nonceEvidence.blockNumber)throw new Error('Attestation and nonce observations differ; repeat inspection');
 return {...nonceEvidence,membership,signatureEncodingValid:true as const,attestationVerified:false as const,retryAuthorized:false as const,settlementVerified:false as const};
}
// Encoding checks do not authenticate signatures. Trusted attester membership,
// signature threshold and message digest verification remain mandatory.
