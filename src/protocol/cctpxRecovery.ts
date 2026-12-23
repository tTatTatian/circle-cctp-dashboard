import {recoverInterruptedDestination} from './cctpxInterruptedDestination';
import {requireMatchingSource} from './cctpxVerifiedSource';
import {recoverInterruptedSource} from './cctpxInterruptedSource';
import {destinationReceiptClients,inspectConfiguredDestinationReceipt} from './cctpxDestinationRpc';
import {readOnlyRecoveryProvider} from './cctpxReadOnlyProvider';
import {CCTPXBridgingProvider} from '@circle-fin/bridge-kit';
import type {EIP1193Provider,Hex} from 'viem';
import {inspectWalletBatch} from './cctpxBatch';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
type Result=Parameters<CCTPXBridgingProvider['hasOutstandingTransfer']>[0];
export function classifyCctpxSubmission(input:{sourceTx?:string;batchId?:string;outstanding:boolean;success:boolean}){
 if(input.sourceTx&&/^0x[0-9a-fA-F]{64}$/.test(input.sourceTx))return input.success?'verify-destination':'inspect-forward-retry';
 if(input.batchId||input.outstanding)return 'monitor-batch';
 return 'inspect-uncertain-submission';
}
export async function inspectEurcRecovery(id:string,provider?:EIP1193Provider){
 return withRecoveryLock(async()=>{
 const storage=window.localStorage;
 const journal=new TransferJournal(storage,'mainnet');
 const record=journal.list().find(r=>r.id===id);
 if(!record||!['submitted','recovery-required','delivered'].includes(record.state))throw new Error('No recoverable transfer');
 const rawIntent=storage.getItem('circle-mainnet-intent:'+id);
 const intent=JSON.parse(rawIntent??'null');
 if(intent?.route?.asset!=='EURC'||intent.route.protocol!=='CCTPX')throw new Error('Not an EURC CCTPx intent');
 const event=JSON.parse(storage.getItem('circle-cctpx-transfer:'+id)??'null');
 const raw=storage.getItem('circle-mainnet-result:'+id);
 const result=raw?JSON.parse(raw) as Result:undefined;
 if(event?.transactionHash&&record.sourceTx&&event.transactionHash.toLowerCase()!==record.sourceTx.toLowerCase())throw new Error('Conflicting source hashes');
 const steps=result?.steps??[];
 const transferSteps=steps.filter(s=>s.name==='transfer');
 if(transferSteps.length>1)throw new Error('Ambiguous SDK transfer steps');
 const step=transferSteps[0] as {batchId?:string;txHash?:string;transactionHash?:string}|undefined;
 if(event?.batchId&&step?.batchId&&event.batchId!==step.batchId)throw new Error('Conflicting batch identifiers');
 if(step?.transactionHash&&step.txHash&&step.transactionHash.toLowerCase()!==step.txHash.toLowerCase())throw new Error('Conflicting SDK source hashes');
 const batchId=event?.batchId??step?.batchId;
 const sdkHash=step?.transactionHash??step?.txHash;
 if(event?.transactionHash&&sdkHash&&event.transactionHash.toLowerCase()!==sdkHash.toLowerCase())throw Error('Conflicting persisted source hash');
 if(sdkHash&&record.sourceTx&&sdkHash.toLowerCase()!==record.sourceTx.toLowerCase())throw new Error('Conflicting SDK source hash');
 const outstanding=result?await Promise.resolve().then(()=>new CCTPXBridgingProvider().hasOutstandingTransfer(result)).catch(()=>true):true;
 const chainIds:Readonly<Partial<Record<number,number>>>={0:1,1:43114,6:8453,14:480,21:57073};
 const chainId=chainIds[intent.route.source];
 let recoveryIssue:string|undefined;
 const batch=provider&&typeof batchId==='string'&&!record.sourceTx&&chainId?await inspectWalletBatch(readOnlyRecoveryProvider(provider),{batchId,wallet:intent.review.wallet,chainId}).catch(e=>{recoveryIssue=e instanceof Error?e.message:String(e);return undefined;}):undefined;
 let recoveredSourceTx:string|undefined;
 if(!record.sourceTx&&chainId&&[0,6].includes(intent.route.source)&&['submitted','recovery-required'].includes(record.state)){
  const persistedHash=event?.transactionHash??sdkHash;
  // A known batch must finish before using any of its receipts.
  const hashes=batchId?(batch?.decision==='inspect-receipts'?batch.hashes:[]):typeof persistedHash==='string'?[persistedHash]:[];
  if(hashes.length){
   try{
    if(persistedHash&&!hashes.some(h=>h.toLowerCase()===persistedHash.toLowerCase()))throw Error('Persisted hash missing from completed batch');
    const config=destinationReceiptClients(intent.route.source);
    if(config.chainId!==chainId)throw Error('Source RPC configuration mismatch');
    const observations=await Promise.allSettled(config.clients.map(client=>recoverInterruptedSource(client,chainId,{wallet:intent.review.wallet,recipient:intent.review.recipient,amount:intent.review.amount,source:intent.route.source,destination:intent.route.destination},hashes,intent.route.speed)));
    const proofs=observations.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
    if(proofs.length!==config.clients.length)throw Error('Independent source RPC observations unavailable');
    const agreed=requireMatchingSource(proofs).sourceTx;
    if(persistedHash&&persistedHash.toLowerCase()!==agreed)throw Error('Recovered source conflicts with persisted hash');
    const fresh=journal.list().find(r=>r.id===id);
    if(!fresh||fresh.state!==record.state||fresh.sourceTx||fresh.destinationTx!==record.destinationTx||storage.getItem('circle-mainnet-intent:'+id)!==rawIntent)throw Error('Journal changed during recovery');
    journal.recordHash(id,'sourceTx',agreed);recoveredSourceTx=agreed;
   }catch(e){recoveryIssue=e instanceof Error?e.message:String(e);}
  }
 }
 let recoveredDestinationTx:string|undefined;
 const knownSource=record.sourceTx??recoveredSourceTx;
 if(knownSource&&!record.destinationTx&&['submitted','recovery-required'].includes(record.state)){
  try{
   const forwardEvent=JSON.parse(storage.getItem('circle-cctpx-forward:'+id)??'null');
   const forwardSteps=steps.filter(s=>s.name==='forward');
   if(forwardSteps.length>1)throw Error('Ambiguous SDK forward steps');
   const forward=forwardSteps[0] as {transactionHash?:string;txHash?:string}|undefined;
   const hashes=[forwardEvent?.transactionHash,forward?.transactionHash,forward?.txHash].filter(h=>h!==undefined&&h!==null);
   if(hashes.length&&hashes.some(h=>typeof h!=='string'||!/^0x[0-9a-f]{64}$/i.test(h)))throw Error('Invalid forward hash');
   const candidates=[...new Set<string>(hashes.map(h=>h.toLowerCase()))];
   if(candidates.length>1)throw Error('Conflicting destination hashes');
   if(candidates.length===1){
    const verified=await recoverInterruptedDestination({wallet:intent.review.wallet,recipient:intent.review.recipient,amount:intent.review.amount,source:intent.route.source,destination:intent.route.destination},knownSource.toLowerCase() as Hex,candidates[0] as Hex,intent.route.speed);
    const fresh=journal.list().find(r=>r.id===id);
    if(!fresh||fresh.state!==record.state||fresh.sourceTx!==knownSource||fresh.destinationTx||storage.getItem('circle-mainnet-intent:'+id)!==rawIntent)throw Error('Journal changed during destination recovery');
    journal.recordHash(id,'destinationTx',verified);recoveredDestinationTx=verified;
   }
  }catch(e){recoveryIssue=e instanceof Error?e.message:String(e);}
 }
 const knownDestination=record.destinationTx??recoveredDestinationTx;
 const destinationReceipt=knownDestination&&[0,6].includes(intent.route.destination)?await inspectConfiguredDestinationReceipt(intent.route.destination,knownDestination as Hex).then(evidence=>({status:'observed' as const,evidence}),()=>({status:'unresolved' as const})): {status:'not-recorded' as const};
 return {id,batch,recoveredSourceTx,recoveredDestinationTx,recoveryIssue,destinationReceipt,decision:classifyCctpxSubmission({sourceTx:record.sourceTx??recoveredSourceTx,batchId,outstanding,success:result?.state==='success'}),outstanding,replacementAllowed:false as const,retryAuthorized:false as const};
 });
}
// Inspection only: never calls bridge or retry. Batch-only results require
// wallet batch status resolution; source hash alone does not authorize retry.
