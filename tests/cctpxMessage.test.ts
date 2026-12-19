import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeCctpxMessageBody} from '../src/protocol/cctpxMessage';
const body='0x8b99e90a0000000000000002f5508b0ed1c86d093c3313e0b473c2d13a54f3c9512be439721a95fd4b765bbe00000000000000000000000000000000000000000000000000000001a13b8600000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000014000000140000000075ddd222a81bfe84192866be7558bdfbf95adde475ddd222a81bfe84192866be7558bdfbf95adde4' as const;
test('Reconstructed Ethereum to Arc fixture matches observed decoded fields',()=>{
 const d=decodeCctpxMessageBody(body);
 assert.equal(d.amount,7000000000n);
 assert.equal(d.tokenId,'0xf5508b0ed1c86d093c3313e0b473c2d13a54f3c9512be439721a95fd4b765bbe');
 assert.equal(d.expirationBlock,0n);assert.equal(d.feeExecuted,0n);
 assert.equal(d.sourceAddress.toLowerCase(),'0x75ddd222a81bfe84192866be7558bdfbf95adde4');
 assert.equal(d.destinationAddress,d.sourceAddress);assert.equal(d.authorization,false);
});
test('reject truncated and unsupported bodies',()=>{
 assert.throws(()=>decodeCctpxMessageBody('0x1234'));
 assert.throws(()=>decodeCctpxMessageBody(('0x00'+body.slice(4)) as typeof body));
});

test('reject legacy truncated fixture and malformed dynamic lengths',()=>{
 assert.throws(()=>decodeCctpxMessageBody('0x8b99e90a0000000000000002f5508b0ed1c86d093c3313e0b473c2d13a54f3c9512be439721a95fd4b765bbe00000000000000000000000000000000000000000000000000000001a13b8600000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000014000000140000000075ddd222a81bfe84192866be7558bdfbf95adde475ddd222a81bfe84192866be7558bdfbf95adde4'));
 assert.throws(()=>decodeCctpxMessageBody((body.slice(0,284)+'00000015'+body.slice(292)) as typeof body));
 assert.throws(()=>decodeCctpxMessageBody((body+'00') as typeof body));
});
