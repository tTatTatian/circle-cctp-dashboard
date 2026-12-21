import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchesTransactionPrestate} from '../src/protocol/cctpxPrestatePolicy';
const valid={transactionIndexMatched:true,configurationStatus:'candidate',nonceStatus:'candidate',traceStatus:'candidate',unrecognizedTransmitterEvents:0};
test('complete prestate evidence matches',()=>assert.equal(matchesTransactionPrestate(valid),true));
test('incorrect transaction index fails closed',()=>assert.equal(matchesTransactionPrestate({...valid,transactionIndexMatched:false}),false));
for(const key of ['configurationStatus','nonceStatus','traceStatus'] as const){
 for(const status of ['unavailable','unsupported','mismatch','unresolved','']){
 test(key+' rejects '+status,()=>assert.equal(matchesTransactionPrestate({...valid,[key]:status}),false));
 }
}
test('unrecognized events fail closed',()=>assert.equal(matchesTransactionPrestate({...valid,unrecognizedTransmitterEvents:1}),false));
