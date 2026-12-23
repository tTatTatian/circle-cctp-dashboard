import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TransferJournal} from '../src/protocol/journal';
const src='0x'+'1'.repeat(64),dst='0x'+'2'.repeat(64);
function setup(environment:'mainnet'|'testnet'='mainnet'){
 const data=new Map<string,string>();
 const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
 const journal=new TransferJournal(storage,environment);
 journal.create('id');for(const state of ['quoted','authorized','submitted'] as const)journal.advance('id',state);
 journal.recordHash('id','sourceTx',src);journal.recordHash('id','destinationTx',dst);journal.advance('id','delivered');
 return {data,journal};
}
test('mainnet delivery remains outstanding until authorized settlement',()=>{
 const {journal}=setup();assert.equal(journal.outstanding().length,1);assert.throws(()=>journal.advance('id','settled'));assert.equal(journal.list()[0].state,'delivered');
});
test('generic mainnet settlement refuses missing, malformed, EURC and unknown intents without changing state',()=>{
 for(const raw of [null,'{','null','{}',JSON.stringify({route:{asset:'EURC',protocol:'CCTPX'}}),JSON.stringify({route:{asset:'USDC',protocol:'CCTPX'}}),JSON.stringify({route:{asset:'EURC',protocol:'CCTP_V2'}}),JSON.stringify({route:{asset:'USDC',protocol:'unknown'}})]){
  const {data,journal}=setup();if(raw!==null)data.set('circle-mainnet-intent:id',raw);
  const snapshot=JSON.stringify(journal.list());assert.throws(()=>journal.advance('id','settled'));assert.equal(JSON.stringify(journal.list()),snapshot);assert.equal(journal.outstanding().length,1);
 }
});
test('generic USDC settlement cannot bypass authenticated reconciliation; testnet unchanged',()=>{
 for(const protocol of ['CCTP_V1','CCTP_V2']){
  const {data,journal}=setup();data.set('circle-mainnet-intent:id',JSON.stringify({route:{asset:'USDC',protocol}}));assert.throws(()=>journal.advance('id','settled'),/authenticated/);assert.equal(journal.outstanding().length,1);assert.equal(journal.list()[0].sourceTx,src);
 }
 const {journal}=setup('testnet');journal.advance('id','settled');assert.equal(journal.outstanding().length,0);
});
