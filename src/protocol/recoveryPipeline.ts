import type {Address,Hex,PublicClient} from 'viem';
import {inspectSourceMessage} from './sourceReceipt';
import {inspectDestinationBinding} from './destinationBinding';
import {inspectDestinationMint} from './destinationReceipt';
import {inspectAttesters} from './attesterConfig';
import {assessRecovery} from './recoveryAssessment';
import {inspectNonce} from './nonceInspection';
import type {ExpectedBurn} from './settlement';
export async function inspectRecovery(input:{source:PublicClient;destination:PublicClient;sourceChainId:number;destinationChainId:number;sourceTransmitter:Address;destinationTransmitter:Address;sourceHash:Hex;destinationHash?:Hex;destinationToken:Address;message:Hex;attestation:Hex;expected:ExpectedBurn}){
 const source=await inspectSourceMessage(input.source,{chainId:input.sourceChainId,hash:input.sourceHash,transmitter:input.sourceTransmitter,attestedMessage:input.message});
 const config=await inspectAttesters(input.destination,input.destinationTransmitter,input.destinationChainId);
 const assessment=await assessRecovery({message:input.message,attestation:input.attestation,expected:input.expected,enabledAttesters:config.enabled,threshold:config.threshold});
 const nonce=await inspectNonce(input.destination,{chainId:input.destinationChainId,transmitter:input.destinationTransmitter,nonce:assessment.nonce as Hex});
 if(!nonce.consumed||!input.destinationHash)return {source,config,assessment,nonce,status:nonce.consumed?'destination-evidence-required':'unused-finalized-nonce',executionEnabled:false as const};
 const binding=await inspectDestinationBinding(input.destination,{chainId:input.destinationChainId,hash:input.destinationHash,transmitter:input.destinationTransmitter,message:input.message});
 const mint=await inspectDestinationMint(input.destination,{chainId:input.destinationChainId,hash:input.destinationHash,token:input.destinationToken,recipient:input.expected.recipient as Address,netAmount:assessment.netAmount});
 if(binding.blockNumber!==mint.blockNumber||binding.blockNumber>nonce.blockNumber)throw new Error('Inconsistent destination evidence');
 return {source,config,assessment,nonce,binding,mint,status:'candidate-settlement-evidence',executionEnabled:false as const};
}
// Candidate inspection only: caller-supplied contracts and expectations are not trusted.
// No journal settlement, signing, retry or broadcasting. Proxy allowlist and real fixtures required.
