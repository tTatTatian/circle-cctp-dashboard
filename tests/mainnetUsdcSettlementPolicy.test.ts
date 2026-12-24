import {test} from 'node:test';
import assert from 'node:assert/strict';
import {missingUsdcSettlementEvidence,type UsdcSettlementEvidence} from '../src/protocol/mainnetUsdcSettlementPolicy';
test('every settlement evidence requirement is mandatory',()=>{
 const keys=missingUsdcSettlementEvidence({});
 assert.equal(keys.length,11);
 const all=Object.fromEntries(keys.map(k=>[k,true])) as UsdcSettlementEvidence;
 assert.deepEqual(missingUsdcSettlementEvidence(all),[]);
 for(const k of keys)assert.deepEqual(missingUsdcSettlementEvidence({...all,[k]:false}),[k]);
});
