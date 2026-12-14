import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TransferJournal} from '../src/protocol/journal';
test('mainnet and testnet journals are isolated and legacy records preserved',()=>{
 const data=new Map<string,string>();
 const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};
 const legacy=new TransferJournal(storage);
 legacy.create('test');legacy.advance('test','quoted');legacy.advance('test','authorized');
 const main=new TransferJournal(storage,'mainnet');
 assert.equal(main.outstanding().length,0);
 main.create('real');main.advance('real','quoted');main.advance('real','authorized');
 assert.deepEqual(main.outstanding().map(r=>r.id),['real']);
 assert.deepEqual(new TransferJournal(storage,'testnet').outstanding().map(r=>r.id),['test']);
 assert.ok(data.has('circle-cctp-journal-v1'));
});
