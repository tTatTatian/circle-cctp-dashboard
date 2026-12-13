import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateV2Message} from '../src/protocol/settlement.ts';
const expected={sourceDomain:6,destinationDomain:0,recipient:'0x'+'11'.repeat(20),burnToken:'0x'+'22'.repeat(20),amount:1000000n};
function fixture(){const bytes=new Uint8Array(376);const view=new DataView(bytes.buffer);view.setUint32(0,1);view.setUint32(4,6);view.setUint32(148,1);bytes.fill(0x22,164,184);bytes.fill(0x11,196,216);view.setBigUint64(240,1000000n);return '0x'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
test('synthetic V2 message matches expected transfer',()=>assert.equal(validateV2Message(fixture(),expected).feeExecuted,0n));
test('reject mismatched transfer details',()=>{for(const change of [{sourceDomain:0},{destinationDomain:6},{amount:1n},{recipient:'0x'+'33'.repeat(20)},{burnToken:'0x'+'44'.repeat(20)}])assert.throws(()=>validateV2Message(fixture(),{...expected,...change}));});
test('reject malformed or truncated messages',()=>{assert.throws(()=>validateV2Message('0xzz',expected));assert.throws(()=>validateV2Message(fixture().slice(0,-2),expected));});
