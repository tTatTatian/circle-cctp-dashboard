import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyMainnetMintAttempt} from '../src/protocol/mainnetMintAttempt';
const nonce='0x'+'ab'.repeat(32);
test('only matching explicit rejection is classified as rejected',()=>{
 const rejected={state:'rejected',nonce,attempt:'attempt-1',rejectedAt:1};
 assert.equal(classifyMainnetMintAttempt(null,nonce),'absent');
 assert.equal(classifyMainnetMintAttempt(JSON.stringify(rejected),nonce),'rejected');
 for(const v of [{...rejected,state:'reserved'},{...rejected,nonce:'0x'+'cd'.repeat(32)},{...rejected,attempt:''},{...rejected,rejectedAt:undefined}])assert.equal(classifyMainnetMintAttempt(JSON.stringify(v),nonce),'blocked');
 assert.equal(classifyMainnetMintAttempt('{',nonce),'blocked');
 assert.equal(classifyMainnetMintAttempt(null,'invalid'),'blocked');
});
