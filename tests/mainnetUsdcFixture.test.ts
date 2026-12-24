import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mainnetDirectBurnPlan} from '../src/protocol/mainnetV2Preflight';
import {directUsdcFixtureIntent,agreeFixtureObservations} from '../src/protocol/mainnetUsdcFixture';
const wallet='0x'+'1'.repeat(40);
test('fixture discovery accepts only exact direct V2 burns on the requested route and speed',()=>{
 for(const [source,destination] of [[6,0],[0,6]])for(const speed of ['SLOW','FAST'] as const){
  const {tx,expected}=mainnetDirectBurnPlan(source,destination,wallet,1000000n,speed,100n);
  assert.deepEqual(directUsdcFixtureIntent(tx,source,destination,speed),expected);
  assert.throws(()=>directUsdcFixtureIntent({...tx,value:1n},source,destination,speed));
  assert.throws(()=>directUsdcFixtureIntent(tx,destination,source,speed));
  assert.throws(()=>directUsdcFixtureIntent(tx,source,destination,speed==='SLOW'?'FAST':'SLOW'));
 }
});
test('historical fixture evidence must agree exactly on independent peers',()=>{
 assert.deepEqual(agreeFixtureObservations({block:1n,nonce:'0x01'},{block:1n,nonce:'0x01'}),{block:1n,nonce:'0x01'});
 assert.throws(()=>agreeFixtureObservations({block:1n,nonce:'0x01'},{block:2n,nonce:'0x01'}));
});
