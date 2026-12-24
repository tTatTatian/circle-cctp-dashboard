import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mainnetDirectBurnPlan} from '../src/protocol/mainnetV2Preflight';
import {directUsdcFixtureIntent,agreeFixtureObservations,isFixtureRpcUnavailable,findFinalizedBlockAtOrAfter} from '../src/protocol/mainnetUsdcFixture';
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

test('only explicit archive refusal may be treated as missing peer evidence',()=>{
 const invalid='Invalid parameters were provided to the RPC method.';
 assert.equal(isFixtureRpcUnavailable(invalid,'Archive requests require a personal token. Get one at: https://www.allnodes.com/publicnode'),true);
 assert.equal(isFixtureRpcUnavailable(invalid,'Malformed request'),false);
 assert.equal(isFixtureRpcUnavailable('Unexpected bytecode fingerprint',''),false);
 assert.equal(isFixtureRpcUnavailable('Independent historical observations disagree',''),false);
});

test('destination timestamp bracketing supports variable and repeated block timestamps',async()=>{
 const reads:bigint[]=[];
 const timestamp=async (n:bigint)=>{assert(n>=0n&&n<=100000n);reads.push(n);return 1000n+n/10n;};
 assert.equal(await findFinalizedBlockAtOrAfter(100000n,2000n,timestamp),10000n);
 assert.equal(await findFinalizedBlockAtOrAfter(100000n,1000n,timestamp),0n);
 assert.equal(await findFinalizedBlockAtOrAfter(100000n,11000n,timestamp),100000n);
 await assert.rejects(findFinalizedBlockAtOrAfter(100000n,11001n,timestamp));
 assert(reads.length<150);
});
