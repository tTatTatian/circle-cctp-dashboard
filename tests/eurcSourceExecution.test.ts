import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requireEurcSourceSlot,directEurcPending,submitReviewedEurcSource,eurcSourceExecutionEnabled,eurcSourceRouteEnabled,eurcManualExecutionEnabled} from '../src/protocol/eurcSourceExecution';
import {reserveEurcSourceAction,recordEurcSourceActionHash} from '../src/protocol/eurcSourceReservation';
import {TransferJournal} from '../src/protocol/journal';
import type {EurcReview} from '../src/protocol/eurcWalletRequest';
import type {EIP1193Provider} from 'viem';
const wallet='0x1111111111111111111111111111111111111111' as const;
const to='0x2222222222222222222222222222222222222222' as const;
const hash=('0x'+'11'.repeat(32)) as `0x${string}`;
const call={from:wallet,to,chainId:8453,value:0n,data:'0xaabb' as const};
const review={request:{source:6,destination:0,wallet,recipient:wallet,amount:'1',speed:'SLOW'},action:'transfer',plan:{approval:call,transfer:{...call,value:20n}}} as unknown as EurcReview;
function fixture(){
 const map=new Map<string,string>();const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}};
 const journal=new TransferJournal(storage,'mainnet');
 return {storage,journal};
}
function pending(f:ReturnType<typeof fixture>){
 f.storage.setItem('circle-mainnet-intent:id',JSON.stringify({adapter:'eurc-direct-v1',route:{asset:'EURC',protocol:'CCTPX',source:6,destination:0,speed:'SLOW'},review:{wallet,recipient:wallet,amount:'1',source:6,destination:0}}));
 f.journal.create('id');f.journal.advance('id','quoted');f.journal.advance('id','authorized');f.journal.advance('id','submitted');
}
test('single outstanding mainnet journal blocks a competing EURC request',()=>{
 const f=fixture();assert.equal(requireEurcSourceSlot(f.storage,review),undefined);
 pending(f);reserveEurcSourceAction(f.storage,'id','transfer',review.plan,1);
 assert.throws(()=>requireEurcSourceSlot(f.storage,review),/never repeat/);
 assert.equal(directEurcPending(f.storage,wallet)[0].transfer?.nonce,1);
});
test('approval hash alone never authorizes a new source transfer',()=>{
 const f=fixture();pending(f);reserveEurcSourceAction(f.storage,'id','approval',review.plan,1);
 recordEurcSourceActionHash(f.storage,'id','approval',hash);
 assert.throws(()=>requireEurcSourceSlot(f.storage,review),/finalized approval/);
 assert.throws(()=>requireEurcSourceSlot(f.storage,{...review,request:{...review.request,speed:'FAST'}}),/never repeat/);
});
test('unreleased wallet executor rejects before asking provider to sign',async()=>{
 if(eurcSourceExecutionEnabled)return;
 let calls=0;const provider={request:async()=>{calls++;throw Error('unexpected');}} as unknown as EIP1193Provider;
 await assert.rejects(()=>submitReviewedEurcSource(provider,review,20n,true),/release not enabled/);
 assert.equal(calls,0);
});

test('EURC mainnet execution is bidirectional but route-scoped and rejects invalid amounts before provider access',async()=>{
 assert.equal(eurcSourceRouteEnabled(6,0),eurcSourceExecutionEnabled);
 assert.equal(eurcSourceRouteEnabled(0,6),eurcSourceExecutionEnabled);
 for(const [source,destination] of [[0,0],[6,6],[0,7],[7,6]])assert.equal(eurcSourceRouteEnabled(source,destination),false);
 let calls=0;const provider={request:async()=>{calls++;throw Error('unexpected');}} as unknown as EIP1193Provider;
 await assert.rejects(()=>submitReviewedEurcSource(provider,{...review,request:{...review.request,source:0,destination:7}},20n,true),/release not enabled/);
 if(eurcSourceExecutionEnabled)for(const [source,destination] of [[6,0],[0,6]])await assert.rejects(()=>submitReviewedEurcSource(provider,{...review,request:{...review.request,source,destination,amount:'0'}},20n,true),/amount/i);
 assert.equal(calls,0);
});

test('manual quote cannot open a wallet before its mode release',async()=>{
 if(eurcManualExecutionEnabled)return;
 let calls=0;const provider={request:async()=>{calls++;throw Error('unexpected');}} as unknown as EIP1193Provider;
 await assert.rejects(()=>submitReviewedEurcSource(provider,{...review,request:{...review.request,delivery:'manual'}},20n,true),/Manual EURC delivery/);
 assert.equal(calls,0);
});

test('manual and automatic modes cannot reuse the same unresolved approval journal',()=>{
 const f=fixture();pending(f);reserveEurcSourceAction(f.storage,'id','approval',review.plan,1);
 recordEurcSourceActionHash(f.storage,'id','approval',hash);
 assert.throws(()=>requireEurcSourceSlot(f.storage,{...review,request:{...review.request,delivery:'manual'}}),/never repeat/);
});
