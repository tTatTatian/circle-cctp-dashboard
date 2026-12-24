import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {EIP1193Provider} from 'viem';
import {onlyReviewedMint} from '../src/protocol/testnetMintWallet';
import {reserveTestnetMintAttempt,hasTestnetMintAttempt} from '../src/protocol/testnetMintAttempt';
const account='0x'+'1'.repeat(40),target='0x'+'2'.repeat(40),data='0x1234' as const;
const tx={method:'eth_sendTransaction',params:[{from:account,to:target,data,value:'0x0'}]};
const storage=()=>{const map=new Map<string,string>();return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}}};
test('only the reviewed destination mint can reach the raw wallet, once',async()=>{
 const calls:string[]=[];const raw={request:async({method}:{method:string})=>{calls.push(method);return method==='eth_chainId'?'0xaa36a7':'0x'+'a'.repeat(64)}} as unknown as EIP1193Provider;
 const p=onlyReviewedMint(raw,{account,target,data},()=>assert.fail('unexpected rejection'));
 const send=p.request as (args:{method:string;params?:unknown})=>Promise<unknown>;
 await assert.rejects(send({...tx,params:[{...tx.params[0],to:account}]}),/does not match/);
 await assert.rejects(send({method:'wallet_sendCalls'}),/prohibited/);
 await send(tx);await assert.rejects(send(tx),/Repeated/);
 assert.deepEqual(calls,['eth_chainId','eth_sendTransaction']);
});
test('only explicit raw EIP-1193 rejection unlocks a new mint; ambiguous failure stays reserved',async()=>{
 for(const code of [4001,-32000,undefined]){
 const s=storage();const reject=reserveTestnetMintAttempt(s,'id','0x'+'1'.repeat(64));
 const raw={request:async({method}:{method:string})=>{if(method==='eth_chainId')return '0xaa36a7';throw Object.assign(Error('wallet error'),{code});}} as unknown as EIP1193Provider;
 const send=onlyReviewedMint(raw,{account,target,data},reject).request as (args:{method:string;params?:unknown})=>Promise<unknown>;
 await assert.rejects(send(tx),/wallet error/);assert.equal(hasTestnetMintAttempt(s,'id'),code!==4001);
 if(code===4001)reserveTestnetMintAttempt(s,'id','0x'+'1'.repeat(64));
 else assert.throws(()=>reserveTestnetMintAttempt(s,'id','0x'+'1'.repeat(64)));
 }
});

test('concurrent mint calls cannot both pass the asynchronous chain check',async()=>{
 let resolveChain!:(value:unknown)=>void;let sends=0;const hashes:string[]=[];
 const raw={request:async({method}:{method:string})=>{if(method==='eth_chainId')return new Promise(resolve=>{resolveChain=resolve;});sends++;return '0x'+'b'.repeat(64);}} as unknown as EIP1193Provider;
 const send=onlyReviewedMint(raw,{account,target,data},()=>assert.fail('unexpected rejection'),hash=>hashes.push(hash)).request as (args:{method:string;params?:unknown})=>Promise<unknown>;
 const first=send(tx);await assert.rejects(send(tx),/Repeated/);resolveChain('0xaa36a7');await first;assert.equal(sends,1);assert.deepEqual(hashes,['0x'+'b'.repeat(64)]);
});
