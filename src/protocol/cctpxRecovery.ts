import {readOnlyRecoveryProvider} from './cctpxReadOnlyProvider';
import {CCTPXBridgingProvider} from '@circle-fin/bridge-kit';
import type {EIP1193Provider} from 'viem';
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
 const intent=JSON.parse(storage.getItem('circle-mainnet-intent:'+id)??'null');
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
 if(sdkHash&&record.sourceTx&&sdkHash.toLowerCase()!==record.sourceTx.toLowerCase())throw new Error('Conflicting SDK source hash');
 const outstanding=result?await new CCTPXBridgingProvider().hasOutstandingTransfer(result):true;
 const chainIds:Readonly<Partial<Record<number,number>>>={0:1,1:43114,6:8453,14:480,21:57073};
 const chainId=chainIds[intent.route.source];
 const batch=provider&&typeof batchId==='string'&&!record.sourceTx&&chainId?await inspectWalletBatch(readOnlyRecoveryProvider(provider),{batchId,wallet:intent.review.wallet,chainId}):undefined;
 return {id,batch,decision:classifyCctpxSubmission({sourceTx:record.sourceTx,batchId,outstanding,success:result?.state==='success'}),outstanding,replacementAllowed:false as const,retryAuthorized:false as const};
 });
}
// Inspection only: never calls bridge or retry. Batch-only results require
// wallet batch status resolution; source hash alone does not authorize retry.
