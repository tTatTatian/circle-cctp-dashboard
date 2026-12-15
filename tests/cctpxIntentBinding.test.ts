import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchEurcIntent as match} from '../src/protocol/cctpxIntentBinding';
test('EURC intent requires exact decoded evidence',()=>{
 const wallet='0x'+'11'.repeat(20),recipient='0x'+'22'.repeat(20),tokenId='0x'+'ab'.repeat(32);
 const intent={wallet,recipient,amount:'1.234567',source:6,destination:0};
 const registry={tokenId,decimals:6};
 const transfer={sender:wallet,recipient,amount:1234567n,source:6,destination:0,tokenId};
 assert.equal(match(intent,transfer,registry),true);
 assert.equal(match(intent,{...transfer,amount:1234568n},registry),false);
 assert.equal(match(intent,{...transfer,recipient:wallet},registry),false);
 assert.equal(match(intent,{...transfer,destination:7},registry),false);
 assert.equal(match(intent,{...transfer,tokenId:'0x'+'cd'.repeat(32)},registry),false);
 assert.throws(()=>match({...intent,amount:'1.2345678'},transfer,registry));
});
