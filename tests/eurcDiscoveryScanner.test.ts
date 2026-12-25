import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scanEurcDiscovery} from '../src/protocol/eurcDiscoveryScanner';
import type {Hex} from 'viem';
const hash=(n:number)=>('0x'+n.toString(16).padStart(64,'0')) as Hex;
function fixture(){
 const values=new Map<string,string>();
 const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}};
 const ranges:[bigint,bigint][]=[];
 const waits:number[]=[];
 const opts={storage,cacheKey:'wallet:6:token',readHead:async()=>10000n,readRange:async(from:bigint,to:bigint)=>{ranges.push([from,to]);return [hash(Number(from))];},wait:async(ms:number)=>{waits.push(ms);}};
 return {values,ranges,waits,opts};
}
test('EURC scans exact 2000 blocks in four batches and reports progress',async()=>{
 const {opts,ranges,values}=fixture(),progress:number[][]=[];
 const result=await scanEurcDiscovery({...opts,onProgress:(done,total)=>progress.push([done,total])});
 assert.equal(result.incomplete,false);
 assert.deepEqual(ranges,[[8001n,8500n],[8501n,9000n],[9001n,9500n],[9501n,10000n]]);
 assert.deepEqual(progress,[[0,2000],[500,2000],[1000,2000],[1500,2000],[2000,2000]]);
 assert.equal(JSON.parse(values.get(opts.cacheKey)!).to,'10000');
});
test('a later disagreement preserves first batch and resumes without rescanning full history',async()=>{
 const {opts,ranges,values}=fixture();
 const result=await scanEurcDiscovery({...opts,readRange:async(from,to)=>{if(from>=8501n)throw Error('Independent RPC observations disagree');return opts.readRange(from,to);}});
 assert.equal(result.incomplete,true);assert.deepEqual(result.hashes,[hash(8001)]);
 assert.equal(JSON.parse(values.get(opts.cacheKey)!).to,'8500');
 ranges.length=0;
 const resumed=await scanEurcDiscovery(opts);
 assert.equal(resumed.incomplete,false);assert.equal(ranges[0][0],8372n);
 assert.ok(resumed.hashes.includes(hash(8001)));
});
test('head outage preserves cached candidates without claiming complete coverage',async()=>{
 const {opts,values,ranges}=fixture();
 values.set(opts.cacheKey,JSON.stringify({hashes:[hash(42)],from:'8001',to:'9000'}));
 const result=await scanEurcDiscovery({...opts,readHead:async()=>{throw Error('head unavailable');}});
 assert.equal(result.incomplete,true);assert.deepEqual(result.hashes,[hash(42)]);assert.deepEqual(ranges,[]);
});
test('transient failures retry with bounded backoff, not semantic mismatch',async()=>{
 const {opts,waits}=fixture();let attempts=0;
 const result=await scanEurcDiscovery({...opts,readHead:async()=>{if(++attempts<3)throw Error('RPC rate limited');return 0n;}});
 assert.equal(result.incomplete,false);assert.deepEqual(waits,[4000,8000]);
});
test('invalid cached checkpoint and hash do not skip requested blocks',async()=>{
 const {opts,values,ranges}=fixture();
 values.set(opts.cacheKey,JSON.stringify({hashes:['not-a-hash'],from:'0',to:'10000'}));
 const result=await scanEurcDiscovery(opts);
 assert.equal(result.incomplete,false);assert.equal(ranges[0][0],8001n);assert.equal(result.hashes.length,4);
});
test('cancelled range cannot advance checkpoint',async()=>{
 const {opts,values}=fixture(),controller=new AbortController();
 const result=await scanEurcDiscovery({...opts,signal:controller.signal,readRange:async()=>{controller.abort();return [hash(1)];}});
 assert.equal(result.incomplete,true);assert.deepEqual(result.hashes,[]);assert.equal(values.has(opts.cacheKey),false);
});
test('storage write failure retains independently observed candidates in memory',async()=>{
 const {opts}=fixture();
 const result=await scanEurcDiscovery({...opts,readHead:async()=>0n,storage:{getItem:()=>null,setItem:()=>{throw Error('storage unavailable');}}});
 assert.equal(result.incomplete,false);assert.deepEqual(result.hashes,[hash(0)]);
});
