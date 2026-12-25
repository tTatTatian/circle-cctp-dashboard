import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildReviewedEurcWalletRequest, type EurcReview} from '../src/protocol/eurcWalletRequest';
const wallet='0x1111111111111111111111111111111111111111' as const;
const service='0x2222222222222222222222222222222222222222' as const;
const now=1700000000000;
function fixture():EurcReview{
 const request={source:6,destination:0,wallet,recipient:wallet,amount:'1',speed:'FAST' as const};
 const call={chainId:8453,from:wallet,to:service,data:'0xaabb' as const,value:20n};
 return {request,action:'transfer',quote:{signedQuote:'0x01',requestedAt:now},plan:{transfer:call,quoteHash:'0x01',quoteExpiryRaw:1700000100n,nativeFeeWei:20n,amount:1000000n,forwardArgsVerified:true},signature:{quoteSignatureVerified:true},expiry:{expiryVerified:true},gas:{nonce:2,gasLimit:100n,gasPriceLimit:2n,l1EstimateWei:30n,estimatedTotalWei:250n,simulationCorroborated:true},sourceIdentity:{identityVerified:true},destinationIdentity:{identityVerified:true},fastCapacity:2000000n,wallet:{balance:1000000n,allowance:1000000n,nativeBalance:1000n,account:{kind:'EOA',code:'0x'}}} as unknown as EurcReview;
}
test('exact wallet transaction uses approved calldata, nonce, value and reviewed gas limits',()=>{
 const r=fixture();
 assert.deepEqual(buildReviewedEurcWalletRequest(r,r,20n,true,now),{from:wallet,to:service,data:'0xaabb',value:'0x14',chainId:'0x2105',nonce:'0x2',gas:'0x64',gasPrice:'0x2'});
});
test('Base data fee acknowledgement, stale review, fee and nonce changes block wallet transaction',()=>{
 const r=fixture();
 assert.throws(()=>buildReviewedEurcWalletRequest(r,r,20n,false,now),/acknowledgement/);
 assert.throws(()=>buildReviewedEurcWalletRequest(r,r,19n,true,now),/protocol fee/);
 assert.throws(()=>buildReviewedEurcWalletRequest(r,r,20n,true,now+120001),/expired/);
 assert.throws(()=>buildReviewedEurcWalletRequest(r,{...r,gas:{...r.gas,nonce:3}},20n,true,now),/Nonce/);
 assert.throws(()=>buildReviewedEurcWalletRequest(r,{...r,gas:{...r.gas,gasPriceLimit:3n}},20n,true,now),/network fees/);
 assert.throws(()=>buildReviewedEurcWalletRequest(r,{...r,fastCapacity:999999n},20n,true,now),/allowance exhausted/);
});
test('changed calldata or allowance blocks rather than silently resubmitting',()=>{
 const r=fixture();
 assert.throws(()=>buildReviewedEurcWalletRequest(r,{...r,plan:{...r.plan,transfer:{...r.plan.transfer,data:'0xccdd'}}},20n,true,now),/differs/);
 assert.throws(()=>buildReviewedEurcWalletRequest(r,{...r,wallet:{...r.wallet,allowance:0n}},20n,true,now),/allowance changed/);
});

test('delegated EOA direct transaction allowed only when delegation remains identical',()=>{
 const original=fixture(),account={kind:'EIP-7702' as const,code:'0xef0100'+'12'.repeat(20)};
 const r={...original,wallet:{...original.wallet,account}};
 assert.equal(buildReviewedEurcWalletRequest(r,r,20n,true,now).from,wallet);
 assert.throws(()=>buildReviewedEurcWalletRequest(r,original,20n,true,now),/delegation changed/);
 assert.throws(()=>buildReviewedEurcWalletRequest(r,{...r,wallet:{...r.wallet,account:{...account,code:'0xef0100'+'34'.repeat(20)}}},20n,true,now),/delegation changed/);
});
