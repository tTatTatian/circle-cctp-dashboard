import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstTwoIndependent,RpcPeerUnavailable,transportUnavailable,ScannerRpcCooldown} from '../src/protocol/conventionalRpc';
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

test('scanner cooldown isolates a throttled host and escalates repeated rate limits',()=>{
 const policy=new ScannerRpcCooldown();
 policy.rateLimit('one',1000);
 assert.equal(policy.available('one',4999),false);
 assert.equal(policy.available('two',1000),true);
 assert.equal(policy.available('one',5000),true);
 policy.rateLimit('one',5000);
 assert.equal(policy.available('one',12999),false);
 assert.equal(policy.available('one',13000),true);
 policy.success('one',13000);
 policy.rateLimit('one',14000);
 assert.equal(policy.available('one',18000),true);
});
test('late success cannot clear an active scanner cooldown',()=>{
 const policy=new ScannerRpcCooldown();
 policy.rateLimit('one',1000);
 policy.success('one',2000);
 assert.equal(policy.available('one',2000),false);
});
test('scanner cooldown expires after a bounded delay and resets after a quiet period',()=>{
 const policy=new ScannerRpcCooldown();
 for(let i=0;i<8;i++)policy.rateLimit('one',1000+i);
 assert.equal(policy.available('one',61006),false);
 assert.equal(policy.available('one',61007),true);
 policy.rateLimit('one',130000);
 assert.equal(policy.available('one',134000),true);
});

test('missing block or receipt is no observation, while a canonical hash mismatch still blocks verification',async()=>{
 const unavailable=Object.assign(new Error('Block at number could not be found'),{name:'BlockNotFoundError'});
 assert.equal(transportUnavailable(unavailable),true);
 assert.deepEqual(await firstTwoIndependent([{host:'lagging',read:async()=>{throw unavailable;}},{host:'one',read:async()=>1},{host:'two',read:async()=>1}],'anchor'),[1,1]);
 assert.equal(transportUnavailable(new Error('Noncanonical receipt block hash mismatch')),false);
});
