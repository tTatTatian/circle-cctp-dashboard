import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertEurcQuoteDeadline} from '../src/protocol/eurcQuoteDeadline';
const now=1700000000000;
const heads=[{number:100n,timestamp:1700000000n},{number:101n,timestamp:1700000001n}];
test('timestamp and block quote expiry use newest independent observation',()=>{
 assert.equal(assertEurcQuoteDeadline(1700000010n,heads,now).mode,'timestamp');
 assert.equal(assertEurcQuoteDeadline((1n<<248n)+103n,heads,now).mode,'block');
});
test('expired, nearly expired, stale heads and unknown modes fail closed',()=>{
 for(const raw of [1700000005n,(1n<<248n)+102n,2n<<248n])assert.throws(()=>assertEurcQuoteDeadline(raw,heads,now));
 assert.throws(()=>assertEurcQuoteDeadline(1700001000n,[heads[0],{...heads[1],timestamp:1699999800n}],now),/Stale/);
});
