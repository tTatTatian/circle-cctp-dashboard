import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Hex,PublicClient} from 'viem';
import {inspectFinalizedRevert} from '../src/protocol/testnetRevertProof';
import {TransferJournal} from '../src/protocol/journal';
import {hasTestnetMintAttempt} from '../src/protocol/testnetMintAttempt';
const hash=(n:number)=>('0x'+n.toString(16).padStart(64,'0')) as Hex;
const wallet='0x'+'1'.repeat(40),target='0x'+'2'.repeat(40),data='0x1234' as Hex;
const expected={chainId:84532,hash:hash(1),wallet,target,data,afterBlock:10n};
const tx={hash:hash(1),from:wallet,to:target,input:data,value:0n,blockNumber:11n,blockHash:hash(11)};
const receipt={transactionHash:hash(1),from:wallet,to:target,status:'reverted',logs:[],blockNumber:11n,blockHash:hash(11)};
const peer=(overrides:Record<string,unknown>={})=>({getChainId:async()=>84532,getTransaction:async()=>tx,getTransactionReceipt:async()=>receipt,getBlock:async(input:{blockTag?:string;blockNumber?:bigint})=>input.blockTag?{number:12n,hash:hash(12)}:{number:11n,hash:hash(11)},...overrides}) as unknown as PublicClient;
test('exact canonical finalized revert is read-only evidence',async()=>assert.deepEqual(await inspectFinalizedRevert(peer(),expected),{hash:hash(1),blockHash:hash(11),blockNumber:'11'}));
test('revert rejects wrong chain, wallet, calldata, value, successful or noncanonical/unfinalized receipt',async()=>{
 for(const change of [{getChainId:async()=>1},{getTransaction:async()=>({...tx,from:target})},{getTransaction:async()=>({...tx,input:'0x1235'})},{getTransaction:async()=>({...tx,value:1n})},{getTransactionReceipt:async()=>({...receipt,status:'success'})},{getTransactionReceipt:async()=>({...receipt,logs:[{}]})},{getTransactionReceipt:async()=>({...receipt,transactionHash:hash(2)})},{getBlock:async()=>({number:10n,hash:hash(10)})},{getBlock:async()=>({number:12n,hash:hash(12)})}])await assert.rejects(inspectFinalizedRevert(peer(change),expected));
 await assert.rejects(inspectFinalizedRevert(peer(),{...expected,afterBlock:11n}));
});
const setup=()=>{const map=new Map<string,string>();return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}}};
test('journal cannot generically advance to failed; malformed failed record blocks recovery',()=>{
 const s=setup(),j=new TransferJournal(s);j.create('x');for(const state of ['quoted','authorized','submitted'] as const)j.advance('x',state);j.recordHash('x','sourceTx',hash(1));
 assert.throws(()=>j.advance('x','failed'));assert.equal(j.outstanding().length,1);
 s.setItem('circle-cctp-journal-v1',JSON.stringify([{id:'x',state:'failed',sourceTx:hash(1)}]));assert.throws(()=>j.outstanding());
 s.setItem('circle-cctp-journal-v1',JSON.stringify([{id:'x',state:'failed',sourceTx:hash(1),sourceRevert:{hash:hash(1),blockHash:hash(11),blockNumber:'11'}}]));assert.equal(j.outstanding().length,0);assert.equal(j.list()[0].sourceTx,hash(1));
});
test('mint remains locked until exact attempt is archived atomically; previous hash cannot be reused',()=>{
 const s=setup(),j=new TransferJournal(s),nonce=hash(7),attempt='original';
 const mint={state:'reserved',nonce,attempt};
 const archive={hash:hash(2),blockHash:hash(11),blockNumber:'11',nonce,attempt};
 const record={id:'x',state:'recovery-required',sourceTx:hash(1)};
 s.setItem('circle-testnet-mint-attempt:x',JSON.stringify(mint));
 s.setItem('circle-cctp-journal-v1',JSON.stringify([{...record,destinationTx:hash(2)}]));
 assert.equal(hasTestnetMintAttempt(s,'x'),true);
 s.setItem('circle-cctp-journal-v1',JSON.stringify([{...record,revertedMints:[archive]}]));
 assert.equal(hasTestnetMintAttempt(s,'x'),false);assert.throws(()=>j.recordHash('x','destinationTx',hash(2)),/Previously reverted/);
 s.setItem('circle-testnet-mint-attempt:x',JSON.stringify({...mint,attempt:'new'}));
 assert.equal(hasTestnetMintAttempt(s,'x'),true);
});
