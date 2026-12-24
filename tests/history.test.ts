import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TransferJournal} from '../src/protocol/journal';
import {readUnifiedHistory} from '../src/protocol/history';
const setup=()=>{const data=new Map<string,string>();const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};return {data,storage};};
test('history isolates environments and preserves duplicate IDs across journals',()=>{
 const {data,storage}=setup();new TransferJournal(storage).create('same');new TransferJournal(storage,'mainnet').create('same');
 data.set('circle-mainnet-intent:same',JSON.stringify({route:{asset:'EURC',protocol:'CCTPX'}}));
 const result=readUnifiedHistory(storage);assert.deepEqual(result.records.map(r=>[r.environment,r.asset,r.id]),[['testnet','USDC','same'],['mainnet','EURC','same']]);assert.equal(result.errors.length,0);
});
test('one corrupt journal or intent does not hide the other history',()=>{
 const {data,storage}=setup();new TransferJournal(storage,'mainnet').create('main');data.set('circle-cctp-journal-v1','{');data.set('circle-mainnet-intent:main','{');
 const result=readUnifiedHistory(storage);assert.equal(result.records.length,1);assert.equal(result.records[0].asset,'Unknown');assert.equal(result.errors.length,2);
});

test('unified history preserves multiple burned conventional records and EURC journal records',()=>{
 const {data,storage}=setup();
 new TransferJournal(storage,'mainnet').create('eurc');
 data.set('circle-mainnet-intent:eurc',JSON.stringify({route:{asset:'EURC',protocol:'CCTPX'}}));
 const base={source:6,destination:0,speed:'SLOW',wallet:'0x1111111111111111111111111111111111111111',amount:'0.05',maxFee:'0',createdAt:1,phase:'mint'};
 data.set('circle-conventional-usdc-v1',JSON.stringify([{...base,id:'a',sourceHash:'0x'+'11'.repeat(32)},{...base,id:'b',sourceHash:'0x'+'22'.repeat(32)}]));
 const result=readUnifiedHistory(storage);
 assert.equal(result.errors.length,0);
 assert.equal(result.records.filter(r=>r.adapter==='conventional'&&r.state==='submitted').length,2);
 assert.equal(result.records.filter(r=>r.asset==='EURC').length,1);
});
test('duplicate conventional source hashes fail closed without hiding EURC history',()=>{
 const {data,storage}=setup();new TransferJournal(storage,'mainnet').create('eurc');
 data.set('circle-mainnet-intent:eurc',JSON.stringify({route:{asset:'EURC',protocol:'CCTPX'}}));
 const base={source:6,destination:0,speed:'SLOW',wallet:'0x1111111111111111111111111111111111111111',amount:'0.05',maxFee:'0',createdAt:1,phase:'mint',sourceHash:'0x'+'11'.repeat(32)};
 data.set('circle-conventional-usdc-v1',JSON.stringify([{...base,id:'a'},{...base,id:'b'}]));
 const result=readUnifiedHistory(storage);assert.equal(result.records.length,1);assert.equal(result.records[0].asset,'EURC');assert.equal(result.errors.length,1);
});
