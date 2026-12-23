import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertNoTestnetMintAttempt,reserveTestnetMintAttempt} from '../src/protocol/testnetMintAttempt';
test('uncertain wallet broadcast survives reload and blocks another mint, independently per transfer',()=>{
 const data=new Map<string,string>();const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};
 const nonce='0x'+'1'.repeat(64);
 assertNoTestnetMintAttempt(storage,'a');reserveTestnetMintAttempt(storage,'a',nonce);
 assert.throws(()=>reserveTestnetMintAttempt(storage,'a',nonce),/already have been submitted/);
 assertNoTestnetMintAttempt(storage,'b');assert.throws(()=>reserveTestnetMintAttempt(storage,'b','bad'));assertNoTestnetMintAttempt(storage,'b');
});
