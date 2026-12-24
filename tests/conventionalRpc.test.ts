import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstTwoIndependent,RpcPeerUnavailable,transportUnavailable} from '../src/protocol/conventionalRpc';
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
test('two complete independent reads bypass slow or unavailable third provider',async()=>{
 const rows=await firstTwoIndependent([
  {host:'slow.example',read:async()=>{await sleep(60);throw new RpcPeerUnavailable('timeout');}},
  {host:'one.example',read:async()=>1n},
  {host:'two.example',read:async()=>1n}
 ],'Base',100);
 assert.deepEqual(rows,[1n,1n]);
});
test('operational read failure uses a different complete provider',async()=>{
 const result=await firstTwoIndependent([
 {host:'bad.example',read:async()=>{throw new RpcPeerUnavailable('rate limit');}},
 {host:'one.example',read:async()=>({chain:8453,code:'abc'})},
 {host:'two.example',read:async()=>({chain:8453,code:'abc'})}
 ],'Base');
 assert.deepEqual(result,[{chain:8453,code:'abc'},{chain:8453,code:'abc'}]);
});
test('one provider and duplicate host cannot authorize critical reads',async()=>{
 await assert.rejects(firstTwoIndependent([{host:'same',read:async()=>1},{host:'same',read:async()=>1}],'Base'),/independent/);
 await assert.rejects(firstTwoIndependent([{host:'one',read:async()=>1},{host:'offline',read:async()=>{throw new RpcPeerUnavailable('timeout');}}],'Base'),/quorum unavailable/);
});
test('observed chain or contract mismatch fails closed rather than choosing another host',async()=>{
 await assert.rejects(firstTwoIndependent([{host:'wrong',read:async()=>{throw Error('Chain ID mismatch');}},{host:'one',read:async()=>1},{host:'two',read:async()=>1}],'Base'),/Chain ID mismatch/);
 assert.equal(transportUnavailable(Object.assign(new Error('execution reverted'),{name:'ContractFunctionRevertedError'})),false);
});
test('deadline terminates slow read without single RPC authorization',async()=>{
 await assert.rejects(firstTwoIndependent([{host:'one',read:async()=>1},{host:'stall',read:()=>new Promise<number>(()=>{})}],'Base',25),/not available within/);
});
