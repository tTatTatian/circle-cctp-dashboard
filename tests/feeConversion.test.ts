import {test} from 'node:test';
import assert from 'node:assert/strict';
import {convertFeesToUsd} from '../src/protocol/feeConversion.ts';
const fees=[{currency:'ETH',amount:'0.001'}];const rates=[{currency:'ETH',usdPerUnit:'2500',observedAt:1000,source:'synthetic test'}];
test('exact conversion',()=>assert.deepEqual(convertFeesToUsd(fees,rates,1000),[{currency:'USD',amount:'2.500000000000000000'}]));
test('missing and stale rates fail closed',()=>{assert.throws(()=>convertFeesToUsd(fees,[],1000));assert.throws(()=>convertFeesToUsd(fees,rates,62000));assert.throws(()=>convertFeesToUsd(fees,rates,999));});
