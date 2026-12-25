import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeFunctionData,encodeAbiParameters,parseAbiParameters,keccak256,parseAbi,zeroAddress,type Hex} from 'viem';
import {directEurcQuoteRequest,buildEurcSourcePlan,assertExactEurcPlannedCall} from '../src/protocol/eurcDirectPlan';
import {mainnetEurcTokenId} from '../src/protocol/cctpxRegistry';
import {decodeCctpxDirectTransfer,cctpxServiceAddresses} from '../src/protocol/cctpxDecoder';
const wallet='0x1111111111111111111111111111111111111111' as const;
const other='0x2222222222222222222222222222222222222222' as const;
const now=1700000000000;
const request={source:6,destination:0,wallet,recipient:wallet,amount:'1.25',speed:'SLOW' as 'FAST'|'SLOW'};
const registry={tokenId:mainnetEurcTokenId,decimals:6,executionAuthorized:false as const,deployments:[{domainId:6,tokenAddress:'0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42'},{domainId:0,tokenAddress:'0x1abaea1f7c830bd89acc67ec4af516284b1bc33c'}].map(d=>({...d,tokenId:mainnetEurcTokenId,tokenManagerAddress:'0x8c27579e24f9f19d96724e19fc059dacd1469e10',enabled:true,decimals:6}))};
const schema=parseAbiParameters('((string quoteType, bytes32 quoteArgsHash, uint256 amount)[] items, uint256 expiry, address feeToken, uint256 nonce, bytes signature) quote');
const hashArgs=(args:string[])=>keccak256(encodeAbiParameters(parseAbiParameters('string[]'),[args]));
const forward={quoteType:'FORWARD',quoteArgsHash:hashArgs(['0','TransferMessage','0x'+'0'.repeat(64),'false','',wallet]),amount:123n};
const forwardFor=(r:typeof request)=>({...forward,quoteArgsHash:hashArgs([String(r.destination),'TransferMessage','0x'+'0'.repeat(64),'false','',r.recipient.toLowerCase()])});
const protocol={quoteType:'PROTOCOL',quoteArgsHash:hashArgs([mainnetEurcTokenId]),amount:10n};
function pre(r:typeof request){return {quoteType:'PRE_FINALITY',quoteArgsHash:keccak256(encodeAbiParameters(parseAbiParameters('string[]'),[[mainnetEurcTokenId,'1250000',String(r.destination)]])),amount:456n};}
function quote(r:typeof request=request,items=r.speed==='FAST'?[forwardFor(r),pre(r),protocol]:[forwardFor(r),protocol]){
 return {request:{...r},requestedAt:now,feeTotalAmount:String(items.reduce((sum,i)=>sum+i.amount,0n)),signedQuote:('0x01'+encodeAbiParameters(schema,[{items,expiry:2000000000n,feeToken:zeroAddress,nonce:0n,signature:('0x'+'22'.repeat(65)) as Hex}]).slice(2)) as Hex};
}
test('Standard and Fast quote requests target Circle directly and use exact six-decimal units',()=>{
 assert.match(directEurcQuoteRequest(request).url,/^https:\/\/iris-api\.circle\.com\/v2\/quote\/cctpx\//);
 assert.deepEqual(directEurcQuoteRequest(request).body.requests.map(x=>x.type),['FORWARD']);
 const fast=directEurcQuoteRequest({...request,speed:'FAST'});
 assert.equal(fast.body.amount,'1250000');
 assert.deepEqual(fast.body.requests.map(x=>x.type),['PRE_FINALITY','FORWARD']);
});
test('direct approval is exactly the selected EURC amount and manager, not service',()=>{
 const p=buildEurcSourcePlan(request,registry,quote(),133n,now);
 assert.equal(p.approval.to.toLowerCase(),registry.deployments[0].tokenAddress);
 const result=decodeFunctionData({abi:parseAbi(['function approve(address spender,uint256 amount) returns (bool)']),data:p.approval.data});
 assert.equal(result.args[0].toLowerCase(),registry.deployments[0].tokenManagerAddress);
 assert.equal(result.args[1],1250000n);
 assert.equal(p.transfer.to.toLowerCase(),cctpxServiceAddresses.mainnet.toLowerCase());
 assert.equal(p.executionAuthorized,false);assert.equal(p.quoteSignatureVerified,false);
});
test('Fast plan in reverse direction binds recipient, domains, finality and native fee',()=>{
 const r={...request,source:0,destination:6,speed:'FAST' as const};
 const p=buildEurcSourcePlan(r,registry,quote(r),589n,now);
 const decoded=decodeCctpxDirectTransfer({from:wallet,to:p.transfer.to,input:p.transfer.data},'mainnet',r.source);
 assert.equal(p.transfer.chainId,1);assert.equal(decoded.destination,6);assert.equal(decoded.recipient,wallet);assert.equal(decoded.minFinalityThreshold,1000);assert.equal(p.transfer.value,589n);assert.equal(p.nativePreFinalityFeeWei,456n);
});
test('reject stale quote, altered amount, wrong fee cap and inconsistent quote total',()=>{
 assert.throws(()=>buildEurcSourcePlan(request,registry,quote(),133n,now+120001),/fresh review/);
 assert.throws(()=>buildEurcSourcePlan({...request,amount:'2'},registry,quote(),133n,now),/intent mismatch/);
 assert.throws(()=>buildEurcSourcePlan(request,registry,quote(),132n,now),/fee exceeds/);
 assert.throws(()=>buildEurcSourcePlan(request,registry,{...quote(),feeTotalAmount:'1'},133n,now),/quoted total differs/);
});
test('reject destination, registry, unknown service fee and automatic speed downgrade',()=>{
 assert.throws(()=>buildEurcSourcePlan({...request,recipient:other},registry,quote(),133n,now),/self-recipient/);
 assert.throws(()=>buildEurcSourcePlan(request,{...registry,deployments:registry.deployments.map(d=>({...d,tokenManagerAddress:other}))},quote(),133n,now),/deployment mismatch/);
 assert.throws(()=>buildEurcSourcePlan(request,registry,quote(request,[{...forward,quoteType:'UNREVIEWED'}]),133n,now),/Unsupported/);
 const fast={...request,speed:'FAST' as const};
 assert.throws(()=>buildEurcSourcePlan(fast,registry,quote(fast,[forward]),589n,now),/Unsupported/);
});
test('review binding rejects modified transaction data, wallet, target, chain or native fee',()=>{
 const {transfer}=buildEurcSourcePlan(request,registry,quote(),133n,now);
 assert.doesNotThrow(()=>assertExactEurcPlannedCall(transfer,{...transfer}));
 for(const changed of [{...transfer,value:134n},{...transfer,chainId:1},{...transfer,from:other},{...transfer,to:other},{...transfer,data:'0x00' as Hex}])assert.throws(()=>assertExactEurcPlannedCall(transfer,changed),/differs/);
});

test('reject mismatched forwarding or protocol fee arguments',()=>{
 for(const items of [[{...forward,quoteArgsHash:protocol.quoteArgsHash},protocol],[forward,{...protocol,quoteArgsHash:forward.quoteArgsHash}]])assert.throws(()=>buildEurcSourcePlan(request,registry,quote(request,items),133n,now),/fee arguments mismatch/);
});

test('manual quote omits forwarding, remains explicitly bound to requested delivery mode',()=>{
 const r={...request,delivery:'manual' as const};
 assert.deepEqual(directEurcQuoteRequest(r).body.requests,[]);
 const q={...quote(request,[protocol]),request:r};
 const plan=buildEurcSourcePlan(r,registry,q,10n,now);
 assert.equal(plan.nativeFeeWei,10n);assert.equal(plan.executionAuthorized,false);
 assert.throws(()=>buildEurcSourcePlan(request,registry,q,133n,now),/intent mismatch/);
 assert.throws(()=>buildEurcSourcePlan(r,registry,{...quote(),request:r},133n,now),/Unsupported/);
});

 test('both EURC directions and speeds bind automatic/manual fee items and exact source chain',()=>{
 for(const [source,destination] of [[6,0],[0,6]])for(const speed of ['SLOW','FAST'] as const)for(const delivery of ['forward','manual'] as const){
 const r={...request,source,destination,speed,delivery};
 const items=[...(delivery==='forward'?[forwardFor(r)]:[]),...(speed==='FAST'?[pre(r)]:[]),protocol];
 const q={...quote(r,items),request:r};
 const cap=items.reduce((sum,item)=>sum+item.amount,0n);
 const plan=buildEurcSourcePlan(r,registry,q,cap,now);
 assert.equal(plan.transfer.chainId,source===0?1:8453);
 assert.equal(plan.transfer.value,cap);
 assert.equal(plan.feeItems.some(item=>item.quoteType==='FORWARD'),delivery==='forward');
 assert.equal(plan.feeItems.some(item=>item.quoteType==='PRE_FINALITY'),speed==='FAST');
 assert.equal(plan.executionAuthorized,false);
 }
 });
