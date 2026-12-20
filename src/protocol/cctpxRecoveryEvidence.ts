import {createPublicClient,custom,type EIP1193Provider,type Hex} from 'viem';
import {verifyCctpxContractIdentity} from './cctpxContractIdentity';
import {TransferJournal} from './journal';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import {inspectCanonicalCctpxIntent} from './cctpxCanonicalIntent';
import {documentedMainnetContracts} from './trustedContracts';
import {readOnlyRecoveryProvider} from './cctpxReadOnlyProvider';
import {inspectConfiguredDestinationReceipt} from './cctpxDestinationRpc';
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
 const identity=await verifyCctpxContractIdentity(client,source);
 const evidence=await inspectCanonicalCctpxIntent(client,{hash:record.sourceTx as Hex,chainId,environment:'mainnet',intent:{wallet:saved.review.wallet,recipient:saved.review.recipient,amount:saved.review.amount,source,destination},registry,transmitter:documentedMainnetContracts(source).messageTransmitter});
 const destinationReceipt=record.destinationTx?await inspectConfiguredDestinationReceipt(destination,record.destinationTx as Hex).then(receipt=>({status:'observed' as const,receipt}),()=>({status:'unresolved' as const})): {status:'not-recorded' as const};
 return {destinationReceipt,id,sourceTx:evidence.sourceTx,blockHash:evidence.blockHash,messageHash:evidence.messageHash,destinationDomain:destination,destinationVerified:false as const,settlementVerified:false as const,intentMatched:true,registryMatched:true,identity,nativeFeePolicy:evidence.nativeFeePolicy,retryAuthorized:false as const};
 });
}
// Does not authorize retry: destination verification and SDK binding remain mandatory.
