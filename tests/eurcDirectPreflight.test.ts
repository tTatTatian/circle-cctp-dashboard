import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseEurcFastCapacity,combineEurcGasFees,classifyEurcWalletCode,eurcFundingEstimate} from '../src/protocol/eurcDirectPreflight';
import {mainnetEurcTokenId} from '../src/protocol/cctpxRegistry';
const capacity=(allowance:unknown)=>({allowances:[{tokenId:mainnetEurcTokenId,allowance}]});
test('fast allowance is interpreted in EURC units, including six-decimal fractions',()=>{
 assert.equal(parseEurcFastCapacity(capacity('12.000001')),12000001n);
 assert.equal(parseEurcFastCapacity(capacity(0)),0n);
 assert.equal(parseEurcFastCapacity(capacity('1.0000001')),1000000n);
 assert.equal(parseEurcFastCapacity(capacity(1698875.7545040462)),1698875754503n);
 for(const v of [-1,1e-8,NaN,Infinity,9007199254740992])assert.throws(()=>parseEurcFastCapacity(capacity(v)));
 assert.throws(()=>parseEurcFastCapacity({allowances:[...capacity('1').allowances,...capacity('2').allowances]}),/ambiguous/);
});
test('combine independently estimated network fees and protocol fees in wei',()=>{
 const input={nativeFeeWei:100n,gas:[10n,11n],gasPrice:[2n,3n],l1Fee:[8n,9n],source:6};
 const result=combineEurcGasFees(input);
 assert.equal(result.gasLimit,14n);assert.equal(result.gasPriceLimit,4n);assert.equal(result.estimatedTotalWei,165n);assert.equal(result.strictFutureL1CeilingVerified,false);
 assert.equal(combineEurcGasFees({...input,source:0,l1Fee:[0n,0n]}).estimatedTotalWei,156n);
});
test('missing independent gas or Base data fee observations fail closed',()=>{
 for(const bad of [{gas:[10n]},{gasPrice:[0n,3n]},{l1Fee:[0n,9n]},{nativeFeeWei:-1n}]){
  assert.throws(()=>combineEurcGasFees({nativeFeeWei:100n,gas:[10n,11n],gasPrice:[2n,3n],l1Fee:[8n,9n],source:6,...bad}));
 }
});

test('only empty or exact EIP-7702 account code can originate direct EURC requests',()=>{
 const delegate='12'.repeat(20);
 assert.deepEqual(classifyEurcWalletCode(undefined),{kind:'EOA',code:'0x'});
 assert.deepEqual(classifyEurcWalletCode('0xef0100'+delegate),{kind:'EIP-7702',code:'0xef0100'+delegate});
 for(const code of ['0x60016000','0xef0101'+delegate,'0xef0100'+delegate+'00','0xef0100','0xef0100'+'00'.repeat(20)])assert.throws(()=>classifyEurcWalletCode(code),/contract wallet/);
});

test('fee review can report underfunding without approving a transaction',()=>{
 assert.deepEqual(eurcFundingEstimate(50n,20n,100n),{minimumWei:120n,shortfallWei:70n,sufficient:false});
 assert.deepEqual(eurcFundingEstimate(120n,20n,100n),{minimumWei:120n,shortfallWei:0n,sufficient:true});
});
