import {test} from 'node:test';
import assert from 'node:assert/strict';
import {type EIP1193Provider,type Hex} from 'viem';
import {createMainnetV2SubmissionBoundary} from '../src/protocol/mainnetV2Boundary';
import {mainnetDirectBurnPlan} from '../src/protocol/mainnetV2Preflight';
const wallet='0x'+'1'.repeat(40);
const hash=('0x'+'2'.repeat(64)) as Hex;
const route={asset:'USDC',source:6,destination:0,protocol:'CCTP_V2' as const,speed:'SLOW' as const};
const review={wallet,recipient:wallet,amount:1000000n,maxFee:100n};
const fake=()=>{const calls:string[]=[];const raw={request:async({method}:{method:string})=>{if(method==='eth_chainId')return '0x2105';if(method==='eth_accounts')return [wallet];if(method==='eth_sendTransaction'){calls.push('send');return hash;}throw Error('Unexpected raw method '+method);}} as unknown as EIP1193Provider;return {raw,calls};};
const hooks=(calls:string[])=>({reserveBurn:async()=>{calls.push('reserve');},verifyMint:async()=>{},reserveMint:()=>()=>{},attestation:async()=>{throw Error('Unexpected attestation');},record:()=>{calls.push('record');}});
const params=(fee:bigint)=>{const {tx}=mainnetDirectBurnPlan(6,0,wallet,1000000n,'SLOW',fee);return {from:tx.from,to:tx.to,data:tx.input};};
test('mainnet wallet boundary never forwards a quote send, excess fee, batch or unknown envelope',async()=>{
 const {raw,calls}=fake(),boundary=createMainnetV2SubmissionBoundary(raw,route,review,hooks(calls));
 await assert.rejects(boundary.provider.request({method:'eth_sendTransaction',params:[params(100n)]}));
 boundary.activate();
 await assert.rejects(boundary.provider.request({method:'eth_sendTransaction',params:[params(101n)]}),/fee cap/);
 await assert.rejects(boundary.provider.request({method:'eth_sendTransaction',params:[{...params(100n),authorizationList:[]} as never]}),/envelope/);
 await assert.rejects(Reflect.apply(boundary.provider.request,boundary.provider,[{method:'wallet_sendCalls',params:[]}]),/RPC prohibited/);
 assert.deepEqual(calls,[]);
});
test('mainnet source burn requires persistent reservation and exactly one raw broadcast',async()=>{
 const {raw,calls}=fake(),b=createMainnetV2SubmissionBoundary(raw,route,review,hooks(calls));b.activate();
 assert.equal(await b.provider.request({method:'eth_sendTransaction',params:[params(100n)]}),hash);
 await assert.rejects(b.provider.request({method:'eth_sendTransaction',params:[params(100n)]}),/Repeated/);
 b.close();assert.equal(b.closedWithoutBurn(),false);assert.deepEqual(calls,['reserve','send','record']);
});
test('mainnet missing proof hooks, wrong recipient, failed persistence and unknown response do not authorize another send',async()=>{
 const {raw,calls}=fake();
 assert.throws(()=>createMainnetV2SubmissionBoundary(raw,route,review,{...hooks(calls),verifyMint:undefined}),/mandatory/);
 assert.throws(()=>createMainnetV2SubmissionBoundary(raw,route,{...review,recipient:'0x'+'3'.repeat(40)},hooks(calls)),/self-recipient/);
 const b=createMainnetV2SubmissionBoundary(raw,route,review,{...hooks(calls),reserveBurn:async()=>{throw Error('storage unavailable');}});b.activate();
 await assert.rejects(b.provider.request({method:'eth_sendTransaction',params:[params(100n)]}),/storage unavailable/);b.close();assert.equal(b.closedWithoutBurn(),true);assert.deepEqual(calls,[]);
});
