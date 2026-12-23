import {planEurcJournalReconciliation} from './cctpxJournalReconciliation';
import {inspectEurcSettlementPolicy} from './cctpxSettlementPolicy';
import {getAddress} from 'viem';
import {decodeCctpxMessageBody} from './cctpxMessage';
import {inspectEurcDestination} from './cctpxDestinationEvidence';
import {inspectHistoricalAttestation} from './cctpxHistoricalAttestation';
import {createPublicClient,custom,type EIP1193Provider,type Hex} from 'viem';
import {verifyCctpxContractIdentity} from './cctpxContractIdentity';
import {TransferJournal} from './journal';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import {inspectCanonicalCctpxIntent} from './cctpxCanonicalIntent';
import {documentedMainnetContracts} from './trustedContracts';
import {readOnlyRecoveryProvider} from './cctpxReadOnlyProvider';
import {inspectDestinationMessage} from './cctpxDestinationMessage';
import {destinationReceiptClients,inspectConfiguredDestinationReceipt} from './cctpxDestinationRpc';
import {withRecoveryLock} from './recoveryLock';
const chainIds:Readonly<Partial<Record<number,number>>>={0:1,1:43114,6:8453,14:480,21:57073};
export async function inspectJournalEurcEvidence(id:string,provider:EIP1193Provider){
 return withRecoveryLock(async()=>{
 const record=new TransferJournal(localStorage,'mainnet').list().find(r=>r.id===id);
 if(!record?.sourceTx||!['submitted','recovery-required','delivered'].includes(record.state))throw new Error('No recorded source transfer');
 const saved=JSON.parse(localStorage.getItem('circle-mainnet-intent:'+id)??'null');
 if(saved?.route?.asset!=='EURC'||saved.route.protocol!=='CCTPX')throw new Error('Not EURC');
 const {source,destination}=saved.route;
 const chainId=chainIds[source];
 if(!chainId)throw new Error('Source chain mapping not verified');
 const registry=await fetchMainnetEurcRegistry(source,destination);
 const client=createPublicClient({transport:custom(readOnlyRecoveryProvider(provider))});
 const evidence=await inspectCanonicalCctpxIntent(client,{hash:record.sourceTx as Hex,chainId,environment:'mainnet',intent:{wallet:saved.review.wallet,recipient:saved.review.recipient,amount:saved.review.amount,source,destination},registry,transmitter:documentedMainnetContracts(source).messageTransmitter});
 const identity=await verifyCctpxContractIdentity(client,source,evidence.blockNumber);
 if(identity.blockHash!==evidence.blockHash)throw new Error('Source receipt identity block mismatch');
 const destinationReceipt=record.destinationTx?await inspectConfiguredDestinationReceipt(destination,record.destinationTx as Hex).then(receipt=>({status:'observed' as const,receipt}),()=>({status:'unresolved' as const})): {status:'not-recorded' as const};
 let tokenDelivery:{status:'unresolved'|'not-recorded'|'candidate';evidence?:Awaited<ReturnType<typeof inspectEurcDestination>>}={status:record.destinationTx?'unresolved':'not-recorded'};
 let historicalAttestation:{status:'unresolved'|'not-recorded'|'candidate';evidence?:Awaited<ReturnType<typeof inspectHistoricalAttestation>>}={status:record.destinationTx?'unresolved':'not-recorded'};
 let destinationMessage:{status:'unresolved'|'not-recorded'|'candidate';nonce?:Hex}={status:record.destinationTx?'unresolved':'not-recorded'};
 if(record.destinationTx&&destinationReceipt.status==='observed'){
 const config=destinationReceiptClients(destination);
 for(const rpc of config.clients){
 // Never combine partial evidence from different RPC attempts.
 destinationMessage={status:'unresolved'};
 historicalAttestation={status:'unresolved'};
 tokenDelivery={status:'unresolved'};
 try{const candidate=await inspectDestinationMessage(rpc,{hash:record.destinationTx as Hex,chainId:config.chainId,domain:destination,sourceMessage:evidence.sourceMessage});
 destinationMessage={status:'candidate',nonce:candidate.nonce};
 historicalAttestation=await inspectHistoricalAttestation(rpc,{hash:record.destinationTx as Hex,chainId:config.chainId,domain:destination,message:candidate.message,attestation:candidate.attestation}).then(evidence=>({status:'candidate' as const,evidence}),()=>({status:'unresolved' as const}));
 const body=decodeCctpxMessageBody(('0x'+candidate.message.slice(298)) as Hex);
 const deployment=registry.deployments.find(d=>d.domainId===destination);
 if(deployment&&body.tokenId===registry.tokenId&&body.destinationAddress===getAddress(saved.review.recipient)&&body.amount===evidence.decoded.amount&&body.sourceAddress===getAddress(saved.review.wallet)&&body.feeExecuted===0n&&body.expirationBlock===0n){
 tokenDelivery=await inspectEurcDestination(rpc,{chainId:config.chainId,hash:record.destinationTx as Hex,token:getAddress(deployment.tokenAddress),recipient:body.destinationAddress,expectedAmount:body.amount}).then(delivery=>delivery.finalityVerified&&delivery.blockHash===candidate.blockHash?{status:'candidate' as const,evidence:delivery}:{status:'unresolved' as const},()=>({status:'unresolved' as const}));
 }
 if(historicalAttestation.status==='candidate'&&tokenDelivery.status==='candidate'&&historicalAttestation.evidence?.blockHash===candidate.blockHash&&historicalAttestation.evidence?.nonce===candidate.nonce)break;}catch{/* Unsupported message or unavailable evidence remains unresolved. */}
 }
 }
 const consolidatedCandidate=historicalAttestation.status==='candidate'&&tokenDelivery.status==='candidate'&&destinationMessage.status==='candidate'&&historicalAttestation.evidence?.blockHash===tokenDelivery.evidence?.blockHash&&historicalAttestation.evidence?.nonce===destinationMessage.nonce;
 const historical=historicalAttestation.evidence;
 const authenticatedCandidate=consolidatedCandidate&&historical!==undefined&&historical.configurationPrestate.status==='candidate'&&historical.nonceStorage.status==='candidate'&&historical.traceEvidence.status==='candidate'&&historical.blockLogBindingMatched&&historical.transactionIndexMatched&&historical.transactionPrestateMatched&&historical.calldataMatched&&historical.nonceConsumed&&historical.nonceUnusedAtParent&&historical.parentMembershipMatched&&historical.blockEndMembershipMatched&&historical.unrecognizedTransmitterEvents===0;
 const settlementPolicy=inspectEurcSettlementPolicy(record,{id,sourceTx:evidence.sourceTx,authenticatedCandidate,tokenDelivery});
 const reconciliation=planEurcJournalReconciliation(record,{id,sourceTx:evidence.sourceTx,authenticatedCandidate,tokenDelivery});
 return {reconciliation,settlementPolicy,authenticatedCandidate,consolidatedCandidate,tokenDelivery,historicalAttestation,destinationMessage,destinationReceipt,id,sourceTx:evidence.sourceTx,blockHash:evidence.blockHash,messageHash:evidence.messageHash,destinationDomain:destination,destinationVerified:false as const,settlementVerified:false as const,intentMatched:true,registryMatched:true,identity,nativeFeePolicy:evidence.nativeFeePolicy,retryAuthorized:false as const};
 });
}
// Does not authorize retry: destination verification and SDK binding remain mandatory.
