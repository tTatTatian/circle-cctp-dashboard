import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Hex} from 'viem';
import {inspectCctpxMessageIdentity,extractCandidateAttestedNonce} from '../src/protocol/cctpxMessageIdentity';
function fixture(changes:Record<number,number>={}):Hex{
 const bytes=new Uint8Array(341);
 bytes[3]=1;bytes[7]=6;
 bytes.set([0x8b,0x99,0xe9,0x0a,0,0,0,0,0,0,0,2],148);
 bytes[148+43]=1;bytes[148+75]=100;
 bytes[148+144]=20;bytes[148+148]=20;
 bytes[148+172]=1;bytes[148+192]=2;
 for(const [offset,value] of Object.entries(changes))bytes[Number(offset)]=value;
 return ('0x'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')) as Hex;
}
test('CCTPx candidate accepts populated nonce and finality without authorizing retry',()=>{
 const result=extractCandidateAttestedNonce(fixture(),fixture({43:1,147:1}));
 assert.equal(result.destinationDomain,0);
 assert.equal(result.retryAuthorized,false);
 assert.equal(result.attestationVerified,false);
});
test('CCTPx rejects modified token, amount, sender, recipient and domains',()=>{
 for(const offset of [191,223,320,340,7,11,75,107,139,143]){
 assert.throws(()=>inspectCctpxMessageIdentity(fixture(),fixture({[offset]:9})));
 }
});
test('CCTPx rejects unsupported hook layout and malformed body',()=>{
 assert.throws(()=>inspectCctpxMessageIdentity(fixture(),fixture({300:1})));
 assert.throws(()=>inspectCctpxMessageIdentity(fixture(),fixture().slice(0,-2) as Hex));
});
test('CCTPx rejects mismatched or missing attested nonce',()=>{
 assert.throws(()=>extractCandidateAttestedNonce(fixture({43:2}),fixture({43:1})));
 assert.throws(()=>extractCandidateAttestedNonce(fixture(),fixture()));
});
