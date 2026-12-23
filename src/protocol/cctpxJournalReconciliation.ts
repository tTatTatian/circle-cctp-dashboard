import type {TransferRecord} from './lifecycle';
import {inspectEurcSettlementPolicy} from './cctpxSettlementPolicy';
type Evidence=Parameters<typeof inspectEurcSettlementPolicy>[1];
// Planning only. No persisted state changes until settlement is authorized.
export function planEurcJournalReconciliation(record:TransferRecord,evidence:Evidence){
 const policy=inspectEurcSettlementPolicy(record,evidence);
 return {id:record.id,previousState:record.state,nextState:record.state,action:policy.candidate?'await-settlement-authorization' as const:'inspect-existing-transfer' as const,mutationAuthorized:false as const,retryAuthorized:false as const};
}
