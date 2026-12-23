import {verifyCctpxContractIdentity} from './cctpxContractIdentity';
import {cctpxServiceAddresses} from './cctpxDecoder';
import {inspectLatestNonce} from './nonceInspection';
import {getAddress,type PublicClient,type Hex} from 'viem';
import {inspectCanonicalCctpxIntent} from './cctpxCanonicalIntent';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import {inspectSourceMessage} from './sourceReceipt';
import {inspectCctpxAttestation} from './cctpxAttestationEvidence';
import {decodeCctpxMessageBody} from './cctpxMessage';
import {documentedMainnetContracts} from './trustedContracts';
import type {EurcIntent} from './cctpxIntentBinding';
const chains:Readonly<Partial<Record<number,number>>>={0:1,1:43114,6:8453,14:480,21:57073};
export async function inspectCctpxForwardEvidence(sourceClient:PublicClient,destinationClient:PublicClient,input:{intent:EurcIntent;sourceTx:Hex;message:Hex;attestation:Hex}){
 const {source,destination}=input.intent;
 const sourceChain=chains[source],destinationChain=chains[destination];
 if(!sourceChain||!destinationChain||source===destination)throw new Error('Unverified chain mapping');
 const [sourceIdentity,destinationIdentity]=await Promise.all([verifyCctpxContractIdentity(sourceClient,source),verifyCctpxContractIdentity(destinationClient,destination)]);
 const registry=await fetchMainnetEurcRegistry(source,destination);
 const sourceTransmitter=documentedMainnetContracts(source).messageTransmitter;
 const destinationTransmitter=documentedMainnetContracts(destination).messageTransmitter;
 const original=await inspectCanonicalCctpxIntent(sourceClient,{hash:input.sourceTx,chainId:sourceChain,environment:'mainnet',intent:input.intent,registry,transmitter:sourceTransmitter});
 const historicalSourceIdentity=await verifyCctpxContractIdentity(sourceClient,source,original.blockNumber);
 if(historicalSourceIdentity.blockHash!==original.blockHash)throw new Error('Source identity block mismatch');
 const binding=await inspectSourceMessage(sourceClient,{chainId:sourceChain,hash:input.sourceTx,transmitter:sourceTransmitter,attestedMessage:input.message});
 const header=input.message.toLowerCase();
 const service='0'.repeat(24)+cctpxServiceAddresses.mainnet.slice(2).toLowerCase();
 if(header.slice(90,154)!==service||header.slice(154,218)!==service||header.slice(218,282)!=='0'.repeat(64))throw new Error('Unexpected CCTPx message endpoints or destination caller');
 const body=decodeCctpxMessageBody(('0x'+input.message.slice(298)) as Hex);
 if(body.tokenId.toLowerCase()!==registry.tokenId.toLowerCase()||body.amount!==original.decoded.amount||body.sourceAddress!==getAddress(input.intent.wallet)||body.destinationAddress!==getAddress(input.intent.recipient)||body.feeExecuted!==0n)throw new Error('Attested EURC intent mismatch or unsupported fee');
 const attestation=await inspectCctpxAttestation(destinationClient,{chainId:destinationChain,sourceDomain:source,destinationDomain:destination,transmitter:destinationTransmitter,message:input.message,attestation:input.attestation});
 const latestNonce=await inspectLatestNonce(destinationClient,{chainId:destinationChain,transmitter:destinationTransmitter,nonce:attestation.nonce});
 if(latestNonce.blockNumber<attestation.nonceEvidence.blockNumber||attestation.nonceEvidence.consumed&&!latestNonce.consumed)throw new Error('Inconsistent nonce observations');
 return {sourceIdentity,destinationIdentity,original,binding,attestation,latestNonce,decision:latestNonce.consumed?'inspect-delivery':'forward-candidate',retryAuthorized:false as const,replacementAllowed:false as const};
}
// Finalized nonce evidence alone cannot authorize a retry; latest nonce,
// deployed identity and journal/SDK binding must also be verified.
