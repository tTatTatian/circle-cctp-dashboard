import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scanNonceReceipt,scanChunkBudget} from '../src/protocol/nonceReceiptScan';
import type {Hex} from 'viem';
const hash=(n:bigint)=>('0x'+n.toString(16).padStart(64,'0')) as Hex;
const store=()=>{const data=new Map<string,string>();return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}}};
test('bounded historical discovery resumes across reload and finds exact nonce receipt',async()=>{
 const storage=store();const ranges:[bigint,bigint][]=[];
 const reader={block:async(n:bigint)=>({number:n,timestamp:n*12n,hash:hash(n)}),logs:async(a:bigint,b:bigint)=>{ranges.push([a,b]);return a<=9000n&&b>=9000n?[{transactionHash:hash(12345n)}]:[];}};
 const run=()=>scanNonceReceipt(storage,'id','source:nonce',120n,{latest:12000n,finalized:11900n},reader);
 assert.equal((await run()).hash,undefined);assert.equal(ranges.length,scanChunkBudget);assert.deepEqual(ranges[0],[0n,999n]);
 assert.equal((await run()).hash,undefined);assert.deepEqual(ranges[4],[4000n,4999n]);
 assert.equal((await run()).hash,hash(12345n));assert.deepEqual(ranges[8],[8000n,8999n]);
});
test('unfinalized windows are rechecked, changed checkpoint or identity restarts, failed range not skipped',async()=>{
 const storage=store();const ranges:bigint[]=[];let altered=false,fail=false;
 const reader={block:async(n:bigint)=>({number:n,timestamp:n*12n,hash:hash(altered?n+100n:n)}),logs:async(a:bigint)=>{ranges.push(a);if(fail)throw Error('429');return [];}};
 const run=(identity='a')=>scanNonceReceipt(storage,'id',identity,0n,{latest:1100n,finalized:999n},reader);
 await run();assert.deepEqual(ranges,[0n,1000n]);await run();assert.equal(ranges.at(-1),1000n);
 altered=true;await run();assert.deepEqual(ranges.slice(-2),[0n,1000n]);
 await run('b');assert.deepEqual(ranges.slice(-2),[0n,1000n]);fail=true;await assert.rejects(run('c'),/429/);fail=false;await run('c');assert.deepEqual(ranges.slice(-2),[0n,1000n]);
});
