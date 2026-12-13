import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TransferJournal} from '../src/protocol/journal.ts';
test('persist transaction evidence without declaring settlement',()=>{const data=new Map<string,string>();const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};const j=new TransferJournal(storage);j.create('x');j.advance('x','quoted');j.advance('x','authorized');j.advance('x','submitted');const hash='0x'+'a'.repeat(64);j.recordHash('x','sourceTx',hash);assert.equal(new TransferJournal(storage).list()[0].sourceTx,hash);assert.throws(()=>j.recordHash('x','sourceTx','0x'+'b'.repeat(64)));assert.throws(()=>j.recordHash('x','destinationTx','invalid'));assert.equal(j.list()[0].state,'submitted');});
