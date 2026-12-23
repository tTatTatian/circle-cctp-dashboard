import {test} from 'node:test';import assert from 'node:assert/strict';
import {archiveEndpoint,archiveRequestAllowed,readOnlyArchiveRequest} from '../scripts/archiveRpcPolicy';
test('only approved HTTPS Chainstack key endpoints accepted',()=>{
 assert.equal(archiveEndpoint('https://base-mainnet.core.chainstack.com/fakekey123456','base'),'https://base-mainnet.core.chainstack.com/fakekey123456');
 for(const url of [undefined,'https://base-mainnet.core.chainstack.com.evil.invalid/fakekey123456','http://base-mainnet.core.chainstack.com/fakekey123456','https://ethereum-mainnet.core.chainstack.com/fakekey123456','https://base-mainnet.core.chainstack.com/fakekey123456?leak=1'])assert.throws(()=>archiveEndpoint(url,'base'));
});
test('archive policy rejects signing and arbitrary tracing and limits requests',async()=>{
 for(const method of ['eth_sendTransaction','eth_sendRawTransaction','personal_sign','wallet_sendCalls','debug_traceCall','trace_transaction'])assert.equal(archiveRequestAllowed(method,[]),false);
 const hash='0x'+'1'.repeat(64);
 assert.equal(archiveRequestAllowed('debug_traceTransaction',[hash,{tracer:'callTracer',timeout:'10s'}]),true);
 assert.equal(archiveRequestAllowed('debug_traceTransaction',[hash,{tracer:'prestateTracer',timeout:'10s',tracerConfig:{diffMode:true}}]),true);
 assert.equal(archiveRequestAllowed('debug_traceTransaction',[hash,{tracer:'arbitraryJavaScript',timeout:'10s'}]),false);
 let calls=0;const mock=async(_url:unknown,init?:RequestInit)=>{calls++;assert.equal(init?.redirect,'error');const request=JSON.parse(String(init?.body));return new Response(JSON.stringify({jsonrpc:'2.0',id:request.id,result:'0x1'}));};
 const request=readOnlyArchiveRequest('https://example.invalid',1,mock as typeof fetch);
 await assert.rejects(()=>request({method:'eth_sendRawTransaction',params:['0x']}),/prohibited/);
 assert.equal(await request({method:'eth_chainId'}),'0x1');await assert.rejects(()=>request({method:'eth_chainId'}),/budget/);assert.equal(calls,1);
});
