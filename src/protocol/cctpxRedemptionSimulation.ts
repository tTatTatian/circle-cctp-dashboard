import {getAddress,parseAbi,encodeFunctionData,type Hex} from 'viem';
import {destinationReceiptClients} from './cctpxDestinationRpc';
import {inspectCctpxForwardEvidence} from './cctpxForwardEvidence';
import {lookupCctpxAttestation} from './cctpxAttestationLookup';
import {documentedMainnetContracts} from './trustedContracts';
import {requireAgreement} from './conventionalCctp';
import type {EurcIntent} from './cctpxIntentBinding';
const abi=parseAbi(['function receiveMessage(bytes message, bytes attestation) returns (bool)']);
export async function simulateImportedEurcRedemption(intent:EurcIntent,sourceTx:Hex){
 if(![0,6].includes(intent.source)||![0,6].includes(intent.destination)||intent.source===intent.destination||getAddress(intent.wallet)!==getAddress(intent.recipient))throw Error('Unsupported recovery intent');
 const attested=await lookupCctpxAttestation(intent.source,sourceTx);
 if(!attested)throw Error('Awaiting official Circle attestation');
 const source=destinationReceiptClients(intent.source),destination=destinationReceiptClients(intent.destination);
 if(source.clients.length!==2||destination.clients.length!==2)throw Error('Two independent peers required');
 const transmitter=getAddress(documentedMainnetContracts(intent.destination).messageTransmitter);
 const observations=await Promise.all(destination.clients.map(async(c,i)=>{
 const evidence=await inspectCctpxForwardEvidence(source.clients[i],c,{intent,sourceTx,message:attested.message,attestation:attested.attestation});
 if(evidence.decision!=='forward-candidate'||evidence.latestNonce.consumed)throw Error('Nonce consumed or recovery unavailable');
 const result=await c.simulateContract({address:transmitter,abi,functionName:'receiveMessage',args:[attested.message,attested.attestation],account:getAddress(intent.wallet)});
 if(result.result!==true)throw Error('Destination simulation did not return success');
 return {sourceBlock:evidence.original.blockHash,nonce:evidence.attestation.nonce,transmitter,success:true};
 }));
 return {...requireAgreement(observations),calldata:encodeFunctionData({abi,functionName:'receiveMessage',args:[attested.message,attested.attestation]}),executionAuthorized:false as const};
}
// Simulation is not proof of token delivery and never authorizes signing.
