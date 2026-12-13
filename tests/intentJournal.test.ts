import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IntentJournal} from '../src/protocol/intentJournal.ts';
const address='0x1111111111111111111111111111111111111111' as const;
const intent={sourceDomain:6,destinationDomain:0,sender:address,recipient:address,burnToken:address,destinationToken:address,amount:1000000n};
test('intent survives reload and rejects changes',()=>{const data=new Map<string,string>();const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};const j=new IntentJournal(storage);assert.throws(()=>j.assertMatches('x',intent));const hash=j.record('x',intent);assert.equal(new IntentJournal(storage).assertMatches('x',intent),hash);assert.throws(()=>j.record('x',{...intent,amount:2n}));assert.throws(()=>j.assertMatches('x',{...intent,destinationDomain:1}));});
