import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reserveEurcSourceAction,recordEurcSourceActionHash,archiveRejectedEurcSourceAction,verifyReservedEurcSourceRevert} from '../src/protocol/eurcSourceReservation';
import type {buildEurcSourcePlan} from '../src/protocol/eurcDirectPlan';
const wallet='0x1111111111111111111111111111111111111111' as const;
const target='0x2222222222222222222222222222222222222222' as const;
const hash=('0x'+'ab'.repeat(32)) as `0x${string}`;
const other=('0x'+'cd'.repeat(32)) as `0x${string}`;
const call={chainId:8453,from:wallet,to:target,data:'0x1234' as const,value:0n};
const plan={approval:call,transfer:{...call,value:100n}} as ReturnType<typeof buildEurcSourcePlan>;
function fixture(){const values=new Map<string,string>();return {values,storage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}}};}
test('reserve before a wallet call and never repeat an unresolved source action',()=>{
 const {storage}=fixture();
 reserveEurcSourceAction(storage,'id','transfer',plan,12);
 assert.throws(()=>reserveEurcSourceAction(storage,'id','transfer',plan,12),/already reserved/);
 assert.throws(()=>reserveEurcSourceAction(storage,'id','approval',plan,13),/already reserved/);
});
test('interrupted approval blocks the source transfer even if a hash was returned',()=>{
 const {storage}=fixture();
 reserveEurcSourceAction(storage,'id','approval',plan,12);
 recordEurcSourceActionHash(storage,'id','approval',hash);
 assert.throws(()=>reserveEurcSourceAction(storage,'id','transfer',plan,13),/unresolved/);
 assert.throws(()=>recordEurcSourceActionHash(storage,'id','approval',other),/conflicting/);
});
test('missing persistence or invalid nonce blocks reservation',()=>{
 const {storage}=fixture();
 assert.throws(()=>reserveEurcSourceAction(storage,'id','transfer',plan,-1),/nonce/);
 assert.throws(()=>reserveEurcSourceAction({getItem:()=>null,setItem:()=>{}},'id','transfer',plan,12),/persistence failed/);
});

test('wallet rejection cannot release a reservation that already has a transaction hash',async()=>{
 const {storage,values}=fixture();reserveEurcSourceAction(storage,'id','transfer',plan,12);recordEurcSourceActionHash(storage,'id','transfer',hash);
 await assert.rejects(()=>archiveRejectedEurcSourceAction({...storage,removeItem:(k:string)=>{values.delete(k);}},'id','transfer'),/has a hash/);
 assert.throws(()=>reserveEurcSourceAction(storage,'id','transfer',plan,12),/already reserved/);
});
test('conflicting or missing revert hash cannot release a source reservation',async()=>{
 const {storage}=fixture();reserveEurcSourceAction(storage,'id','transfer',plan,12);recordEurcSourceActionHash(storage,'id','transfer',hash);
 await assert.rejects(()=>verifyReservedEurcSourceRevert(storage,'id','transfer',other),/No matching/);
});
