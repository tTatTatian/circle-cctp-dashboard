import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareCctpxRetry as prepare} from '../src/protocol/cctpxRetryPolicy';
test('only confirmed original transfer and downstream failure qualify',()=>{
 const hash='0x'+'ab'.repeat(32);
 const input={sourceTx:hash,verifiedSourceTx:hash,intentBound:true,registryVerified:true,destinationDelivered:false,resultState:'error',steps:[{name:'transfer',state:'success',transactionHash:hash},{name:'forward',state:'error'}]};
 assert.equal(prepare(input).executionAuthorized,false);
 assert.throws(()=>prepare({...input,intentBound:false}));
 assert.throws(()=>prepare({...input,destinationDelivered:true}));
 assert.throws(()=>prepare({...input,steps:[{name:'transfer',state:'success',batchId:'batch'},{name:'forward',state:'error'}]}));
 assert.throws(()=>prepare({...input,steps:[{name:'transfer',state:'error',transactionHash:hash}]}));
});
