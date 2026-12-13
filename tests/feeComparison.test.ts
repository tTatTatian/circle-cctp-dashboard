import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareFees,type ComparableQuote} from '../src/protocol/feeComparison.ts';
const a:ComparableQuote={mode:'standard',complete:true,fees:[{currency:'USD',amount:'0.1'},{currency:'USD',amount:'0.2'}]};
const b:ComparableQuote={mode:'fast',complete:true,fees:[{currency:'USD',amount:'0.3'}]};
test('exact decimal tie',()=>{assert.equal(compareFees(a,b,'USD').cheapest,'tie');});
test('reject incomplete and mixed currencies',()=>{assert.equal(compareFees(a,{...b,complete:false},'USD').status,'unavailable');assert.equal(compareFees(a,{...b,fees:[{currency:'ETH',amount:'0.3'}]},'USD').status,'unavailable');});
