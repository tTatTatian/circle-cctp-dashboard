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
