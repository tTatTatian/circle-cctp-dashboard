import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareCctpRetry} from '../src/protocol/retryPreparation.ts';
const record={id:'test',state:'recovery-required' as const,sourceTx:'0x'+'ab'.repeat(32)};
const burn={name:'burn',state:'success',txHash:record.sourceTx};
const failed={name:'fetchAttestation',state:'error'};
test('prepare interrupted transfer without enabling execution',()=>{assert.equal(prepareCctpRetry(record,{state:'error',steps:[burn,failed]}).executionEnabled,false);assert.throws(()=>prepareCctpRetry(record,{state:'error',steps:[failed]}));assert.throws(()=>prepareCctpRetry(record,{state:'error',steps:[burn,burn,failed]}));assert.throws(()=>prepareCctpRetry(record,{state:'error',steps:[burn,failed,{name:'mint',state:'error',txHash:record.sourceTx}]}));});
