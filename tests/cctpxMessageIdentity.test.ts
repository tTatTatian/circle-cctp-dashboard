import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Hex} from 'viem';
import {inspectCctpxMessageIdentity} from '../src/protocol/cctpxMessageIdentity';
function fixture(changes:Record<number,number>={}):Hex{
 const bytes=new Uint8Array(376);
 bytes[3]=1;bytes[151]=1;bytes[11]=6;bytes[311]=10;
 for(const [offset,value] of Object.entries(changes))bytes[Number(offset)]=value;
 return ('0x'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')) as Hex;
}
test('candidate identity permits attestation-populated fields without authorizing settlement',()=>{
 const result=inspectCctpxMessageIdentity(fixture(),fixture({43:1,147:1,343:5,375:1}));
 assert.equal(result.immutableFieldsMatched,true);
 assert.equal(result.settlementVerified,false);
 assert.equal(result.retryAuthorized,false);
});
test('rejects changed destination domain and burn intent',()=>{
 for(const offset of [11,183,215,247,279,311])assert.throws(()=>inspectCctpxMessageIdentity(fixture(),fixture({[offset]:9})));
});
test('rejects excessive executed fee',()=>assert.throws(()=>inspectCctpxMessageIdentity(fixture(),fixture({343:11}))));
test('rejects truncated messages and unsupported burn version',()=>{
 assert.throws(()=>inspectCctpxMessageIdentity(fixture(),'0x01'));
 assert.throws(()=>inspectCctpxMessageIdentity(fixture(),fixture({151:2})));
});
