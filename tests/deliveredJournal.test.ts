import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TransferJournal} from '../src/protocol/journal.ts';
test('verified delivery unlocks new transfers without losing transaction evidence',()=>{
 const store=new Map<string,string>();const j=new TransferJournal({getItem:k=>store.get(k)??null,setItem:(k,v)=>{store.set(k,v);}});
 j.create('a');j.advance('a','quoted');j.advance('a','authorized');j.advance('a','submitted');
 assert.equal(j.outstanding().length,1);
 assert.throws(()=>j.advance('a','delivered'));
 j.recordHash('a','sourceTx','0x'+'1'.repeat(64));j.recordHash('a','destinationTx','0x'+'2'.repeat(64));
 j.advance('a','delivered');assert.equal(j.outstanding().length,0);
 assert.throws(()=>j.advance('a','submitted'));
 j.advance('a','recovery-required');assert.equal(j.outstanding().length,1);
 j.advance('a','delivered');j.advance('a','settled');assert.equal(j.list()[0].destinationTx,'0x'+'2'.repeat(64));
});
