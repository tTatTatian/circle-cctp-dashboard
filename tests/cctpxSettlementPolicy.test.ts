import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectEurcSettlementPolicy} from '../src/protocol/cctpxSettlementPolicy';
const sourceTx=('0x'+'11'.repeat(32)) as `0x${string}`;
const destinationTx=('0x'+'22'.repeat(32)) as `0x${string}`;
const record={id:'transfer',state:'submitted' as const,sourceTx,destinationTx};
const delivery={destinationTx,finalityVerified:true,tokenDeliveryMatched:true};
const evidence={id:record.id,sourceTx,authenticatedCandidate:true,tokenDelivery:{evidence:delivery}};
test('matching evidence is candidate only',()=>assert.deepEqual(inspectEurcSettlementPolicy(record,evidence),{candidate:true,settlementAuthorized:false,retryAuthorized:false}));
for(const changed of [{id:'other'},{sourceTx:destinationTx},{destinationTx:sourceTx},{destinationTx:undefined},{state:'settled' as const}]){
 test('rejects journal mismatch '+JSON.stringify(changed),()=>assert.equal(inspectEurcSettlementPolicy({...record,...changed},evidence).candidate,false));
}
test('rejects unauthenticated evidence',()=>assert.equal(inspectEurcSettlementPolicy(record,{...evidence,authenticatedCandidate:false}).candidate,false));
test('rejects absent delivery',()=>assert.equal(inspectEurcSettlementPolicy(record,{...evidence,tokenDelivery:{}}).candidate,false));
for(const key of ['finalityVerified','tokenDeliveryMatched'] as const){
 test('rejects false '+key,()=>assert.equal(inspectEurcSettlementPolicy(record,{...evidence,tokenDelivery:{evidence:{...delivery,[key]:false}}}).candidate,false));
}
