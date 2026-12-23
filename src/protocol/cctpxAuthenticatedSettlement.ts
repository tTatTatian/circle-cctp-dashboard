import {getAddress,decodeEventLog,parseAbiItem,keccak256,type Address,type Hex,type PublicClient} from 'viem';
import {inspectCanonicalCctpxIntent} from './cctpxCanonicalIntent';
import {verifyCctpxContractIdentity} from './cctpxContractIdentity';
import {destinationReceiptClients} from './cctpxDestinationRpc';
import {inspectDestinationMessage} from './cctpxDestinationMessage';
import {inspectHistoricalAttestation} from './cctpxHistoricalAttestation';
import {inspectEurcDestination} from './cctpxDestinationEvidence';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import {lookupCctpxAttestation} from './cctpxAttestationLookup';
import {decodeCctpxMessageBody} from './cctpxMessage';
import {documentedMainnetContracts} from './trustedContracts';
import type {TransferRecord} from './lifecycle';
import type {EurcIntent} from './cctpxIntentBinding';
const transfer=parseAbiItem('event Transfer(address indexed from,address indexed to,uint256 value)');
const zero='0x0000000000000000000000000000000000000000';
type Observation={blockHash:string;messageHash:string;proofHash:string};
export function requireCorroboration(observations:readonly Observation[]){
 const first=observations[0];
 if(observations.length<2||!first||observations.some(o=>!/^0x[0-9a-f]{64}$/i.test(o.blockHash)||!/^0x[0-9a-f]{64}$/i.test(o.messageHash)||!/^0x[0-9a-f]{64}$/i.test(o.proofHash)||o.blockHash!==first.blockHash||o.messageHash!==first.messageHash||o.proofHash!==first.proofHash))throw Error('Independent RPC observations unavailable or disagree');
 return first;
}
export function validateEurcSettlementRecord(record:TransferRecord,rawIntent:string|null){
 if(!['submitted','recovery-required','delivered'].includes(record.state)||!record.sourceTx||!record.destinationTx||![record.sourceTx,record.destinationTx].every(h=>/^0x[0-9a-f]{64}$/i.test(h)))throw Error('Both original transaction hashes are required');
 const saved=JSON.parse(rawIntent??'null');
 if(saved?.route?.asset!=='EURC'||saved.route.protocol!=='CCTPX'||![0,6].includes(saved.route.source)||saved.route.destination!==0||saved.route.source===saved.route.destination||!['FAST','SLOW'].includes(saved.route.speed))throw Error('No release-verified EURC settlement route');
 const intent:EurcIntent={wallet:getAddress(saved.review.wallet),recipient:getAddress(saved.review.recipient),amount:saved.review.amount,source:saved.route.source,destination:saved.route.destination};
 if(typeof intent.amount!=='string'||!/^\d+(\.\d{1,6})?$/.test(intent.amount)||!/[1-9]/.test(intent.amount))throw Error('Invalid original amount');
 return {intent,speed:saved.route.speed as 'FAST'|'SLOW',sourceTx:record.sourceTx.toLowerCase() as Hex,destinationTx:record.destinationTx.toLowerCase() as Hex};
}
async function requireTokenMovement(client:PublicClient,input:{hash:Hex;blockHash:Hex;token:Address;senders:readonly Address[];recipient:Address;amount:bigint}){
 const receipt=await client.getTransactionReceipt({hash:input.hash});
 if(receipt.transactionHash.toLowerCase()!==input.hash||receipt.status!=='success'||receipt.blockHash!==input.blockHash)throw Error('Token movement receipt mismatch');
 const matches=receipt.logs.filter(log=>{
  if(getAddress(log.address)!==input.token)return false;
  try{const {args}=decodeEventLog({abi:[transfer],data:log.data,topics:log.topics,strict:true});return input.senders.includes(getAddress(args.from))&&getAddress(args.to)===input.recipient&&args.value===input.amount;}catch{return false;}
 });
 if(matches.length!==1)throw Error('Exact token movement not uniquely proven');
}
// No wallet provider or signing path. Public RPCs are a trust assumption; a
// missing trace, unavailable endpoint, incompatible contract or fee blocks settlement.
export async function verifyAuthenticatedEurcSettlement(record:TransferRecord,rawIntent:string|null){
 const {intent,speed,sourceTx,destinationTx}=validateEurcSettlementRecord(record,rawIntent);
 const registry=await fetchMainnetEurcRegistry(intent.source,intent.destination);
 const sourceDeployment=registry.deployments.find(d=>d.domainId===intent.source),destinationDeployment=registry.deployments.find(d=>d.domainId===intent.destination);
 if(!sourceDeployment||!destinationDeployment)throw Error('Registry route incomplete');
 const source=destinationReceiptClients(intent.source),destination=destinationReceiptClients(intent.destination);
 const sources=await Promise.all(source.clients.map(async client=>{
  const original=await inspectCanonicalCctpxIntent(client,{hash:sourceTx,chainId:source.chainId,environment:'mainnet',settlementOnlyContractSource:true,intent,registry,transmitter:documentedMainnetContracts(intent.source).messageTransmitter});
  const identity=await verifyCctpxContractIdentity(client,intent.source,original.blockNumber);
  if(identity.blockHash!==original.blockHash||original.decoded.minFinalityThreshold!==(speed==='FAST'?1000:2000))throw Error('Source identity or speed mismatch');
  await requireTokenMovement(client,{hash:sourceTx,blockHash:original.blockHash,token:getAddress(sourceDeployment.tokenAddress),senders:[getAddress(intent.wallet)],recipient:getAddress(sourceDeployment.tokenManagerAddress),amount:original.decoded.amount});
  if((await client.getBlock({blockNumber:original.blockNumber})).hash!==original.blockHash)throw Error('Source observation changed');
  return original;
 }));
 requireCorroboration(sources.map(s=>({blockHash:s.blockHash,messageHash:s.messageHash,proofHash:s.sourceCallHash})));
 const original=sources[0];
 const iris=await lookupCctpxAttestation(intent.source,sourceTx);
 if(!iris)throw Error('Circle attestation unavailable');
 const observations=await Promise.all(destination.clients.map(async client=>{
  const received=await inspectDestinationMessage(client,{hash:destinationTx,chainId:destination.chainId,domain:intent.destination,sourceMessage:original.sourceMessage});
  if(received.message.toLowerCase()!==iris.message.toLowerCase()||received.attestation.toLowerCase()!==iris.attestation.toLowerCase())throw Error('Destination message disagrees with Circle attestation');
  const body=decodeCctpxMessageBody(('0x'+received.message.slice(298)) as Hex);
  if(body.amount!==original.decoded.amount||body.sourceAddress!==getAddress(intent.wallet)||body.destinationAddress!==getAddress(intent.recipient)||body.tokenId!==registry.tokenId||body.feeExecuted!==0n||body.expirationBlock!==0n)throw Error('Unsupported executed EURC intent or fee');
  const historical=await inspectHistoricalAttestation(client,{hash:destinationTx,chainId:destination.chainId,domain:intent.destination,message:received.message,attestation:received.attestation});
  if(!historical.transactionPrestateMatched||!historical.transactionIndexMatched||historical.configurationPrestate.status!=='candidate'||historical.nonceStorage.status!=='candidate'||historical.traceEvidence.status!=='candidate'||historical.unrecognizedTransmitterEvents!==0||historical.blockHash!==received.blockHash||historical.nonce!==received.nonce)throw Error('Historical attester configuration unresolved');
  const delivery=await inspectEurcDestination(client,{chainId:destination.chainId,hash:destinationTx,token:getAddress(destinationDeployment.tokenAddress),recipient:getAddress(intent.recipient),expectedAmount:body.amount});
  if(!delivery.finalityVerified||!delivery.tokenDeliveryMatched||delivery.blockHash!==received.blockHash)throw Error('Finalized destination token delivery unresolved');
  await requireTokenMovement(client,{hash:destinationTx,blockHash:received.blockHash,token:getAddress(destinationDeployment.tokenAddress),senders:[zero,getAddress(destinationDeployment.tokenManagerAddress)],recipient:getAddress(intent.recipient),amount:body.amount});
  if((await client.getBlock({blockNumber:historical.blockNumber})).hash!==received.blockHash)throw Error('Destination observation changed');
  return {blockHash:received.blockHash,messageHash:keccak256(received.message),proofHash:keccak256(received.attestation)};
 }));
 return {source:requireCorroboration(sources.map(s=>({blockHash:s.blockHash,messageHash:s.messageHash,proofHash:s.sourceCallHash}))),destination:requireCorroboration(observations),sourceTx,destinationTx,route:'Base-to-Ethereum EURC',sourceKind:original.sourceKind,retryAuthorized:false as const};
}
