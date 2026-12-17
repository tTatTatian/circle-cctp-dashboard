import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeCctpxMessageBody} from '../src/protocol/cctpxMessage';
const body='0x8b99e90a00000000000000026ca9e29fa53becc29becaf4a90b9ca7a995ad4d2234880da13ca38c657fb241c0000000000000000000000000000000000000000000000000000000009c5b78b00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001400000014000000004f4b212af8b5020399dde325e1bc5b33b53db70b8d5333d3d9683d4d67f329027f0f5d4057f3306b' as const;
test('real EURC destination calldata body',()=>{
 const d=decodeCctpxMessageBody(body);
 assert.equal(d.tokenId,'0x6ca9e29fa53becc29becaf4a90b9ca7a995ad4d2234880da13ca38c657fb241c');
 assert.equal(d.amount,0x9c5b78bn);
 assert.equal(d.sourceAddress.toLowerCase(),'0x4f4b212af8b5020399dde325e1bc5b33b53db70b');
 assert.equal(d.destinationAddress.toLowerCase(),'0x8d5333d3d9683d4d67f329027f0f5d4057f3306b');
 assert.equal(d.feeExecuted,0n);assert.equal(d.authorization,false);
});
