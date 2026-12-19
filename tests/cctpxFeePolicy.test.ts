import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeAbiParameters,parseAbiParameters,keccak256,zeroAddress,type Hex} from 'viem';
import {inspectCctpxNativeFeePolicy} from '../src/protocol/cctpxFeePolicy';
const tokenId=('0x'+'11'.repeat(32)) as Hex;
const schema=parseAbiParameters('((string quoteType, bytes32 quoteArgsHash, uint256 amount)[] items, uint256 expiry, address feeToken, uint256 nonce, bytes signature) quote');
const item={quoteType:'PRE_FINALITY',quoteArgsHash:keccak256(encodeAbiParameters(parseAbiParameters('string[]'),[[tokenId,'1000000','0']])),amount:123n};
const quote=(items:typeof item[],feeToken:Hex=zeroAddress)=>('0x01'+encodeAbiParameters(schema,[{items,expiry:2000000000n,feeToken,nonce:0n,signature:('0x'+'22'.repeat(65)) as Hex}]).slice(2)) as Hex;
const transfer={sender:zeroAddress,recipient:zeroAddress,source:6,destination:0,amount:1000000n,tokenId,minFinalityThreshold:1000,signedQuote:quote([item])};
test('fast quote binds native fee to original transfer',()=>{
 const result=inspectCctpxNativeFeePolicy(transfer);
 assert.equal(result.nativePreFinalityFee,123n);
 assert.equal(result.destinationFeeAuthorized,false);
});
test('standard quote excludes pre-finality fee',()=>{
 assert.equal(inspectCctpxNativeFeePolicy({...transfer,minFinalityThreshold:2000,signedQuote:quote([])}).nativePreFinalityFee,0n);
});
test('rejects fee currency, amount, domain and speed mismatches',()=>{
 for(const t of [{...transfer,amount:2000000n},{...transfer,destination:1},{...transfer,minFinalityThreshold:2000},{...transfer,signedQuote:quote([])},{...transfer,signedQuote:quote([item],'0x1111111111111111111111111111111111111111')}]){
 assert.throws(()=>inspectCctpxNativeFeePolicy(t));
 }
});
