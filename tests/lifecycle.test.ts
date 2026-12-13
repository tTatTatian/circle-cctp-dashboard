import {test} from 'node:test';
import assert from 'node:assert/strict';
import {transition,assertNewSubmission,executionGuard,type TransferRecord} from '../src/protocol/lifecycle.ts';
test('valid progression and no repeat submission',()=>{let r:TransferRecord={id:'test',state:'draft'};r=transition(r,'quoted');r=transition(r,'authorized');assert.doesNotThrow(()=>assertNewSubmission(r));r=transition(r,'submitted');assert.throws(()=>assertNewSubmission(r));r=transition(r,'recovery-required');assert.throws(()=>transition(r,'authorized'));assert.throws(()=>transition(r,'settled'));r=transition({...r,destinationTx:'test-evidence'},'settled');assert.equal(r.state,'settled');});
test('existing source transaction prevents new submission',()=>assert.throws(()=>assertNewSubmission({id:'test',state:'authorized',sourceTx:'existing'})));
test('execution remains disabled',()=>assert.throws(executionGuard));
