import {type PublicClient,type Hex,type Address} from 'viem';
import {inspectAttesters} from './attesterConfig';
import {verifyAttesterSignatures} from './attesterVerification';
import {inspectNonce} from './nonceInspection';
export async function inspectCctpxAttestation(client:PublicClient,input:{chainId:number;sourceDomain:number;destinationDomain:number;transmitter:Address;message:Hex;attestation:Hex}){
 const m=input.message.toLowerCase();
 if(!/^0x(?:[0-9a-f]{2})+$/.test(m)||![678,684].includes(m.length)||m.slice(2,10)!=='00000001')throw new Error('Invalid V2 message');
 if(Number(BigInt('0x'+m.slice(10,18)))!==input.sourceDomain||Number(BigInt('0x'+m.slice(18,26)))!==input.destinationDomain||input.sourceDomain===input.destinationDomain)throw new Error('Message domain mismatch');
 const nonce=('0x'+m.slice(26,90)) as Hex;
 const config=await inspectAttesters(client,input.transmitter,input.chainId);
 const signers=await verifyAttesterSignatures(input.message,input.attestation,config.enabled,config.threshold);
 const nonceEvidence=await inspectNonce(client,{chainId:input.chainId,transmitter:input.transmitter,nonce});
 return {nonce,signers,configBlock:config.blockNumber,nonceEvidence,authorization:false as const};
}
// Candidate evidence only; trusted transmitter identity, historical attester
// configuration and CCTPx-specific hook semantics remain required.
