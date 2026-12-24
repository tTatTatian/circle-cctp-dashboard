import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessReleaseRequirements,releaseRequirements,releaseRouteReport} from '../src/protocol/releaseReadiness';
test('all release requirements are individually mandatory in the diagnostic report',()=>{
 const all=Object.fromEntries(releaseRequirements.map(k=>[k,true]));
 assert.deepEqual(assessReleaseRequirements(all),[]);
 for(const k of releaseRequirements)assert.deepEqual(assessReleaseRequirements({...all,[k]:false}),[k]);
 assert.deepEqual(assessReleaseRequirements({}),releaseRequirements);
});
test('every staged route remains locked until registered and ordered',()=>{
 const rows=releaseRouteReport();assert.ok(rows.length>8);assert.ok(rows.every(r=>!r.enabled));
 for(const stage of [1,2,3,4])assert.ok(rows.some(r=>r.stage===stage));
 assert.equal(rows.filter(r=>r.stage===1).length,2);assert.equal(rows.filter(r=>r.stage===2).length,2);assert.equal(rows.filter(r=>r.stage===3).length,4);
 assert.ok(rows.some(r=>r.route.source===4&&r.route.protocol==='CCTP_V1'));
});
