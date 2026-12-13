import {withRecoveryLock} from './recoveryLock';
import {inspectRecovery} from './recoveryPipeline';
import type {TransferJournal} from './journal';
type Input=Parameters<typeof inspectRecovery>[0];
export async function inspectJournalRecovery(journal:TransferJournal,id:string,input:Input){
 return withRecoveryLock(async()=>{
  const record=journal.list().find(r=>r.id===id);
  if(!record||!['submitted','recovery-required'].includes(record.state)||!record.sourceTx)throw new Error('No recoverable source transaction recorded');
  if(record.sourceTx.toLowerCase()!==input.sourceHash.toLowerCase())throw new Error('Source transaction mismatch');
  if(record.destinationTx&&record.destinationTx.toLowerCase()!==input.destinationHash?.toLowerCase())throw new Error('Destination transaction mismatch');
  const result=await inspectRecovery(input);
  return {id,result,executionEnabled:false as const};
 });
}
// Journal identifiers are hints, not authenticated transfer intent.
// Never settle or retry from this read-only assessment.
