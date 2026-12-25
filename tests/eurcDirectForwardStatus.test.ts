import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseEurcForwardStatus} from '../src/protocol/eurcDirectForwardStatus';
const hash='0x'+'22'.repeat(32);
const message='0x'+'00000001'+'00000006'+'00000000'+'00'.repeat(136)+'8b99e90a0000000000000002'+'00'.repeat(181);
const row={status:'complete',message,attestation:'0x'+'11'.repeat(65),forwardTxHash:hash,forwardState:'COMPLETE'};
test('Circle forwarded hash remains a candidate, never settlement proof',()=>{
 const data=parseEurcForwardStatus({messages:[row]},6);
 assert.equal(data.destinationCandidate,hash);assert.equal(data.settlementVerified,false);
 assert.equal(parseEurcForwardStatus({messages:[{...row,forwardState:'FAILED'}]},6).destinationCandidate,undefined);
});
test('missing, pending and ambiguous responses preserve original source state',()=>{
 assert.equal(parseEurcForwardStatus({messages:[]},6).attestation,'pending');
 assert.equal(parseEurcForwardStatus({messages:[{status:'pending_confirmations'}]},6).attestation,'pending');
 assert.throws(()=>parseEurcForwardStatus({messages:[row,row]},6),/Ambiguous/);
 assert.throws(()=>parseEurcForwardStatus({messages:[row]},0),/Unexpected/);
});
