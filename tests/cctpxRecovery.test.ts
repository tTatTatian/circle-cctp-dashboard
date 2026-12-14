import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyCctpxSubmission as classify} from '../src/protocol/cctpxRecovery';
test('uncertain and batch submissions never become retry candidates',()=>{
 assert.equal(classify({outstanding:false,success:false}),'inspect-uncertain-submission');
 assert.equal(classify({batchId:'batch',outstanding:false,success:false}),'monitor-batch');
 assert.equal(classify({outstanding:true,success:false}),'monitor-batch');
 assert.equal(classify({sourceTx:'invalid',outstanding:false,success:false}),'inspect-uncertain-submission');
 const sourceTx='0x'+'ab'.repeat(32);
 assert.equal(classify({sourceTx,outstanding:true,success:false}),'inspect-forward-retry');
 assert.equal(classify({sourceTx,outstanding:false,success:true}),'verify-destination');
});
