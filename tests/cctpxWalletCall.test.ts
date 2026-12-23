import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractCctpxWalletCall,sourceCallHash} from '../src/protocol/cctpxWalletCall';
import {cctpxServiceAddresses} from '../src/protocol/cctpxDecoder';
import type {Hex} from 'viem';
const outer={from:'0x'+'11'.repeat(20),to:'0x'+'22'.repeat(20),input:'0x1234' as Hex};
const wallet='0x'+'33'.repeat(20),service=cctpxServiceAddresses.mainnet;
const call={type:'CALL',from:wallet,to:service,input:'0x12345678'};
const root=(calls:unknown[])=>({type:'CALL',...outer,calls});
const extract=(trace:unknown)=>extractCctpxWalletCall(trace,outer,wallet,'mainnet');
test('binds unique successful nested call to recorded smart account and outer transaction',()=>{
 const result=extract(root([{type:'CALL',from:outer.to,to:wallet,input:'0x',calls:[call]}]));
 assert.equal(result.from.toLowerCase(),wallet);assert.equal(result.to,service);assert.equal(result.input,call.input);
 assert.match(sourceCallHash(result),/^0x[0-9a-f]{64}$/);
});
test('rejects altered root, wrong wallet, duplicate calls and malformed trace',()=>{
 for(const trace of [{...root([call]),input:'0x'},root([{...call,from:outer.from}]),root([call,call]),root([{...call,input:'0xno'}]),root([{...call,type:'DELEGATECALL'}]),root([{...call,calls:{}}])])assert.throws(()=>extract(trace));
});
test('ignores reverted ancestors and rejects reverted or absent service call',()=>{
 const failed={type:'CALL',from:outer.to,to:wallet,input:'0x',error:'execution reverted',calls:[call]};
 assert.throws(()=>extract(root([failed])));assert.throws(()=>extract(root([{...call,error:'revert'}])));
 assert.equal(extract(root([failed,call])).input,call.input);
});
