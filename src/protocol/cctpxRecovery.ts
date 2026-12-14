import {CCTPXBridgingProvider} from '@circle-fin/bridge-kit';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
type Result=Parameters<CCTPXBridgingProvider['hasOutstandingTransfer']>[0];
export function classifyCctpxSubmission(input:{sourceTx?:string;batchId?:string;outstanding:boolean;success:boolean}){
 if(input.sourceTx&&/^0x[0-9a-fA-F]{64}$/.test(input.sourceTx))return input.success?'verify-destination':'inspect-forward-retry';
 if(input.batchId||input.outstanding)return 'monitor-batch';
 return 'inspect-uncertain-submission';
}
export async function inspectEurcRecovery(id:string){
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
 if(event?.txHash&&record.sourceTx&&event.txHash.toLowerCase()!==record.sourceTx.toLowerCase())throw new Error('Conflicting source hashes');
 const outstanding=result?await new CCTPXBridgingProvider().hasOutstandingTransfer(result):true;
 return {id,decision:classifyCctpxSubmission({sourceTx:record.sourceTx,batchId:event?.batchId,outstanding,success:result?.state==='success'}),outstanding,replacementAllowed:false as const,retryAuthorized:false as const};
 });
}
// Inspection only: never calls bridge or retry. Batch-only results require
// wallet batch status resolution; source hash alone does not authorize retry.
