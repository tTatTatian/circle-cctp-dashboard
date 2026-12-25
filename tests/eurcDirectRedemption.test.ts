import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildEurcRedemptionWalletRequest,type EurcRedemptionReview} from '../src/protocol/eurcDirectRedemption';
const wallet='0x1111111111111111111111111111111111111111' as const;
const transmitter='0x2222222222222222222222222222222222222222' as const;
const hash=('0x'+'11'.repeat(32)) as `0x${string}`;
const now=1700000000000;
const r={id:'id',sourceTx:hash,sourceBlock:hash,intent:{wallet,recipient:wallet,source:0,destination:6,amount:'1'},simulation:{nonce:hash,transmitter,calldata:'0xaabb'},walletNonce:2,gas:100n,gasPrice:2n,l1FeeWei:20n,estimatedNetworkFeeWei:220n,maxFeeWei:250n,createdAt:now} as unknown as EurcRedemptionReview;
test('EURC redemption wallet request binds exact nonce, calldata, recipient and gas cap',()=>{
 const tx=buildEurcRedemptionWalletRequest(r,r,true,now);
 assert.equal(tx.data,'0xaabb');assert.equal(tx.chainId,'0x2105');assert.equal(tx.value,'0x0');assert.equal(tx.nonce,'0x2');
 assert.throws(()=>buildEurcRedemptionWalletRequest(r,r,false,now),/acknowledgement/);
 assert.throws(()=>buildEurcRedemptionWalletRequest(r,{...r,walletNonce:3},true,now),/changed/);
 assert.throws(()=>buildEurcRedemptionWalletRequest(r,{...r,simulation:{...r.simulation,calldata:'0xccdd'}},true,now),/changed/);
 assert.throws(()=>buildEurcRedemptionWalletRequest(r,{...r,gasPrice:3n},true,now),/changed/);
});
