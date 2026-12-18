import test from 'node:test';
import assert from 'node:assert/strict';
import type {EIP1193Provider} from 'viem';
import {pollCctpxRetry} from '../src/protocol/cctpxPollRetry';
const hash='0x'+'11'.repeat(32);
const other='0x'+'22'.repeat(32);
const wallet='0x'+'33'.repeat(20);
type Result=Parameters<typeof pollCctpxRetry>[0];
test('conflicting source hashes never reach wallet',async()=>{
 const provider={request:async()=>{throw Error('Unexpected wallet access');}} as unknown as EIP1193Provider;
 const result={state:'error',steps:[{name:'transfer',state:'success',transactionHash:hash,txHash:other},{name:'forward',state:'error'}]} as unknown as Result;
 await assert.rejects(()=>pollCctpxRetry(result,provider,wallet,hash),/Conflicting SDK hashes/);
});
test('failed original transfer cannot be retried through forwarding path',async()=>{
 const provider={request:async()=>{throw Error('Unexpected wallet access');}} as unknown as EIP1193Provider;
 const result={state:'error',steps:[{name:'transfer',state:'error',transactionHash:hash}]} as unknown as Result;
 await assert.rejects(()=>pollCctpxRetry(result,provider,wallet,hash),/Source hash mismatch/);
});
