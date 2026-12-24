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

test('corroborated traces and signed inspection cannot substitute for historical execution proof',()=>{
 const keys=missingUsdcSettlementEvidence({});
 const all=Object.fromEntries(keys.map(k=>[k,true])) as UsdcSettlementEvidence;
 const candidate={...all,historicalAttestationVerified:false,transactionPrestateVerified:false,historicalTraceCorroborated:true,inspectionOnly:true};
 assert.deepEqual(missingUsdcSettlementEvidence(candidate),['historicalAttestationVerified','transactionPrestateVerified']);
});
test('nonboolean evidence cannot satisfy any settlement requirement',()=>{
 const keys=missingUsdcSettlementEvidence({});
 const all=Object.fromEntries(keys.map(k=>[k,true])) as UsdcSettlementEvidence;
 for(const k of keys)for(const value of [undefined,null,1,'true',{}]){
 assert.deepEqual(missingUsdcSettlementEvidence({...all,[k]:value} as UsdcSettlementEvidence),[k]);
 }
});
