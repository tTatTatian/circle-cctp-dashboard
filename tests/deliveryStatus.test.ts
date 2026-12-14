import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliveryStatus} from '../src/protocol/deliveryStatus.ts';
test('delivery requires verified canonical receipt; finality is separate',()=>{
 for(const receiptVerified of [false,true])for(const canonical of [false,true])for(const finalityVerified of [false,true]){
 assert.equal(deliveryStatus({receiptVerified,canonical,finalityVerified}),receiptVerified&&canonical?(finalityVerified?'Finalized':'Completed'):'Processing');
 }
});
