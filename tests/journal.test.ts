import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TransferJournal} from '../src/protocol/journal.ts';
test('journal persists across instances and rejects duplicate IDs',()=>{const data=new Map<string,string>();const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};const j=new TransferJournal(storage);j.create('a');j.advance('a','quoted');j.advance('a','authorized');const restored=new TransferJournal(storage);assert.equal(restored.outstanding()[0].id,'a');assert.throws(()=>restored.create('a'));assert.throws(()=>restored.advance('a','settled'));});
test('corrupt storage fails closed',()=>assert.throws(()=>new TransferJournal({getItem:()=>'{',setItem:()=>{}}).list()));

test('testnet transaction evidence cannot be attached to a second record',()=>{
 const data=new Map<string,string>();const j=new TransferJournal({getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v)}});
 for(const id of ['a','b']){j.create(id);for(const s of ['quoted','authorized','submitted'] as const)j.advance(id,s);}
 const hash='0x'+'ab'.repeat(32);j.recordHash('a','sourceTx',hash);assert.throws(()=>j.recordHash('b','sourceTx','0x'+'AB'.repeat(32)),/another testnet record/);assert.equal(j.list()[1].sourceTx,undefined);
});
