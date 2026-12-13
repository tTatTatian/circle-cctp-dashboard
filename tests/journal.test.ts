import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TransferJournal} from '../src/protocol/journal.ts';
test('journal persists across instances and rejects duplicate IDs',()=>{const data=new Map<string,string>();const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};const j=new TransferJournal(storage);j.create('a');j.advance('a','quoted');j.advance('a','authorized');const restored=new TransferJournal(storage);assert.equal(restored.outstanding()[0].id,'a');assert.throws(()=>restored.create('a'));assert.throws(()=>restored.advance('a','settled'));});
test('corrupt storage fails closed',()=>assert.throws(()=>new TransferJournal({getItem:()=>'{',setItem:()=>{}}).list()));
