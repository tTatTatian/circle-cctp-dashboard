import {type Hex} from 'viem';
import {destinationReceiptClients} from './cctpxDestinationRpc';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import {inspectCctpxSourceForReconciliation} from './cctpxVerifiedSource';
import {inspectDestinationMessage} from './cctpxDestinationMessage';
import type {EurcIntent} from './cctpxIntentBinding';
// A destination hash is only recorded after the source and destination message
// bindings agree independently. This never marks a transfer delivered or settled.
export async function recoverInterruptedDestination(intent:EurcIntent,sourceTx:Hex,destinationTx:Hex,speed:'FAST'|'SLOW'){
 if(![0,6].includes(intent.source)||![0,6].includes(intent.destination)||intent.source===intent.destination||![sourceTx,destinationTx].every(h=>/^0x[0-9a-f]{64}$/i.test(h)))throw Error('Unsupported interrupted destination recovery');
 const registry=await fetchMainnetEurcRegistry(intent.source,intent.destination);
 const source=destinationReceiptClients(intent.source),destination=destinationReceiptClients(intent.destination);
 const observations=await Promise.all(source.clients.map(async (client,i)=>{
  const original=await inspectCctpxSourceForReconciliation(client,{hash:sourceTx,chainId:source.chainId,intent,registry,speed});
  const received=await inspectDestinationMessage(destination.clients[i],{hash:destinationTx,chainId:destination.chainId,domain:intent.destination,sourceMessage:original.sourceMessage});
  return [original.blockHash,original.messageHash,original.sourceCallHash,original.sourceKind,received.blockHash,received.nonce,received.message,received.attestation].join(':');
 }));
 if(observations.length<2||!observations.every(o=>o===observations[0]))throw Error('Independent message observations disagree');
 return destinationTx;
}
