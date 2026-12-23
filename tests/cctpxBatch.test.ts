import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyBatchStatus} from '../src/protocol/cctpxBatch';
test('batch recovery never authorizes replacement',()=>{
 const hash='0x'+'ab'.repeat(32);
 assert.equal(classifyBatchStatus({status:100}).decision,'pending');
 const done=classifyBatchStatus({status:200,receipts:[{transactionHash:hash},{transactionHash:hash}]});
 assert.deepEqual(done.hashes,[hash]);
 assert.equal(classifyBatchStatus({status:200,receipts:[{transactionHash:hash},{transactionHash:'invalid'}]}).decision,'manual-inspection');
 assert.deepEqual(classifyBatchStatus({status:200,receipts:[{transactionHash:hash},{transactionHash:'0x'+('AB'.repeat(32))}]}).hashes,[hash]);
 assert.equal(done.decision,'inspect-receipts');
 for(const status of [100,200,400,500,600])assert.equal(classifyBatchStatus({status}).replacementAllowed,false);
 assert.throws(()=>classifyBatchStatus({status:'200'}));
});
