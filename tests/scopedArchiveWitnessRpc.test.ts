import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scopedArchiveWitnessRpc} from '../scripts/scopedArchiveWitnessRpc';
const addr='0x'+'12'.repeat(20),slot='0x'+'34'.repeat(32),hash='0x'+'56'.repeat(32);
const endpoint='https://ethereum-mainnet.core.chainstack.com/fakekey123456';
const anchor={hash,height:100n},selector={blockHash:hash,requireCanonical:true};
test('temporary archive scope permits only selected account/slot and exact historical block',async()=>{
 let calls=0;
 const fetcher=async(_url:unknown,init?:RequestInit)=>{calls++;assert.equal(init?.redirect,'error');const p=JSON.parse(String(init?.body));return new Response(JSON.stringify({jsonrpc:'2.0',id:p.id,result:{ok:true}}));};
 const rpc=scopedArchiveWitnessRpc(endpoint,anchor,[{address:addr,slots:[slot]}],fetcher as typeof fetch);
 await rpc.request('eth_chainId',[]);await rpc.request('eth_getProof',[addr,[slot],selector]);await rpc.request('eth_getCode',[addr,'0x64']);
 for(const [m,p] of [['eth_getProof',[addr,[hash],selector]],['eth_getProof',[addr,[slot],'latest']],['eth_getCode',[addr,'0x65']],['eth_getCode',['0x'+'00'.repeat(20),selector]],['eth_sendRawTransaction',['0x']],['debug_traceTransaction',[hash,{}]]] as [string,unknown[]][])await assert.rejects(()=>rpc.request(m,p),/scope/);
 assert.equal(calls,3);assert.equal(rpc.requests,3);
});
test('archive request ceiling and secret sanitization',async()=>{
 const rpc=scopedArchiveWitnessRpc(endpoint,anchor,[{address:addr,slots:[slot]}],(async()=>{throw Error(endpoint)}) as typeof fetch);
 await assert.rejects(()=>rpc.request('eth_chainId',[]),e=>e instanceof Error&&e.message==='Archive RPC unavailable');
 for(let i=1;i<45;i++)await assert.rejects(()=>rpc.request('eth_chainId',[]),/unavailable/);
 await assert.rejects(()=>rpc.request('eth_chainId',[]),/budget/);assert.equal(rpc.requests,45);
 assert.throws(()=>scopedArchiveWitnessRpc(undefined,anchor,[]),/not configured/);
});
