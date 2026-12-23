import {type Hex} from 'viem';
import {destinationReceiptClients} from './cctpxDestinationRpc';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import {inspectCanonicalCctpxIntent} from './cctpxCanonicalIntent';
import {verifyCctpxContractIdentity} from './cctpxContractIdentity';
import {documentedMainnetContracts} from './trustedContracts';
import {inspectDestinationMessage} from './cctpxDestinationMessage';
import type {EurcIntent} from './cctpxIntentBinding';
// A destination hash is only recorded after the source and destination message
// bindings agree independently. This never marks a transfer delivered or settled.
export async function recoverInterruptedDestination(intent:EurcIntent,sourceTx:Hex,destinationTx:Hex){
 if(![0,6].includes(intent.source)||![0,6].includes(intent.destination)||intent.source===intent.destination||![sourceTx,destinationTx].every(h=>/^0x[0-9a-f]{64}$/i.test(h)))throw Error('Unsupported interrupted destination recovery');
 const registry=await fetchMainnetEurcRegistry(intent.source,intent.destination);
 const source=destinationReceiptClients(intent.source),destination=destinationReceiptClients(intent.destination);
 const observations=await Promise.all(source.clients.map(async (client,i)=>{
  const original=await inspectCanonicalCctpxIntent(client,{hash:sourceTx,chainId:source.chainId,environment:'mainnet',intent,registry,transmitter:documentedMainnetContracts(intent.source).messageTransmitter});
  const identity=await verifyCctpxContractIdentity(client,intent.source,original.blockNumber);
  if(identity.blockHash!==original.blockHash)throw Error('Source identity block mismatch');
  const received=await inspectDestinationMessage(destination.clients[i],{hash:destinationTx,chainId:destination.chainId,domain:intent.destination,sourceMessage:original.sourceMessage});
  return [original.blockHash,original.messageHash,received.blockHash,received.nonce,received.message,received.attestation].join(':');
 }));
 if(observations.length<2||!observations.every(o=>o===observations[0]))throw Error('Independent message observations disagree');
 return destinationTx;
}
