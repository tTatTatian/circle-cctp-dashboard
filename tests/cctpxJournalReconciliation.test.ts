import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planEurcJournalReconciliation} from '../src/protocol/cctpxJournalReconciliation';
const sourceTx='0x'+'11'.repeat(32),destinationTx='0x'+'22'.repeat(32);
const evidence={id:'transfer',sourceTx,authenticatedCandidate:true,tokenDelivery:{evidence:{destinationTx,finalityVerified:true,tokenDeliveryMatched:true}}};
for(const state of ['submitted','recovery-required','delivered'] as const){
 test('preserves '+state+' with matching evidence',()=>{
 const record=Object.freeze({id:'transfer',state,sourceTx,destinationTx});
 assert.deepEqual(planEurcJournalReconciliation(record,evidence),{id:'transfer',previousState:state,nextState:state,action:'await-settlement-authorization',mutationAuthorized:false,retryAuthorized:false});
 });
 test('preserves '+state+' with unresolved evidence',()=>{
 const record=Object.freeze({id:'transfer',state,sourceTx,destinationTx});
 const plan=planEurcJournalReconciliation(record,{...evidence,authenticatedCandidate:false});
 assert.equal(plan.nextState,state);assert.equal(plan.action,'inspect-existing-transfer');assert.equal(plan.mutationAuthorized,false);assert.equal(plan.retryAuthorized,false);
 });
}
