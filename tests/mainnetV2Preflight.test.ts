import {test} from 'node:test';
import assert from 'node:assert/strict';
import {minimumFeeUnits,mainnetDirectBurnPlan,requireMatchingEndpoint,isPublicRpcUnavailable} from '../src/protocol/mainnetV2Preflight';
import {bindDirectUsdcCalldata} from '../src/protocol/usdcV2Intent';
import {resolveOrderedMainnetCapability,rolloutStage,type VerifiedCapability,type ExecutionRoute} from '../src/protocol/executionCapabilities';
const wallet='0x'+'1'.repeat(40);
test('minimum fee in USDC base units rounds up without floating point arithmetic',()=>{
 assert.equal(minimumFeeUnits(1000000n,1.3),130n);assert.equal(minimumFeeUnits(1n,0.001),1n);assert.equal(minimumFeeUnits(1000000n,0),0n);
 for(const fee of [-1,NaN,Infinity,10000,0.0001])assert.throws(()=>minimumFeeUnits(1000000n,fee));
});
test('direct mainnet burn plan binds both direction, speed, recipient, amount and fee',()=>{
 for(const [source,destination] of [[6,0],[0,6]])for(const speed of ['SLOW','FAST'] as const){
  const {tx,expected}=mainnetDirectBurnPlan(source,destination,wallet,1000000n,speed,123n);
  assert.equal(bindDirectUsdcCalldata(tx,expected).maxFee,123n);
  assert.equal(bindDirectUsdcCalldata(tx,expected).min,speed==='FAST'?1000:2000);
 }
 assert.throws(()=>mainnetDirectBurnPlan(6,6,wallet,1000000n,'SLOW',0n));assert.throws(()=>mainnetDirectBurnPlan(1,6,wallet,1000000n,'FAST',0n));assert.throws(()=>mainnetDirectBurnPlan(6,0,wallet,1000000n,'FAST',1000000n));
});
test('two matching observations required',()=>{
 assert.deepEqual(requireMatchingEndpoint([{block:1n},{block:1n}]),{block:1n});
 assert.throws(()=>requireMatchingEndpoint([{block:1n}]));assert.throws(()=>requireMatchingEndpoint([{block:1n},{block:2n}]));
});
const cap=(asset:'USDC'|'EURC',source:number,destination:number,speed:'SLOW'|'FAST'):VerifiedCapability=>({asset,source,destination,speed,protocol:asset==='USDC'?'CCTP_V2':'CCTPX',adapterId:'fixture',registryVerified:true,walletVerified:true,recoveryVerified:true,receiptVerified:true,regressionVerified:true});
test('mainnet release order cannot skip prerequisite directions or speeds',()=>{
 const slow=[cap('USDC',6,0,'SLOW'),cap('USDC',0,6,'SLOW')];
 const fast=[cap('USDC',6,0,'FAST'),cap('USDC',0,6,'FAST')];
 const eurc=[cap('EURC',6,0,'SLOW'),cap('EURC',0,6,'SLOW'),cap('EURC',6,0,'FAST'),cap('EURC',0,6,'FAST')];
 const other=cap('USDC',2,3,'SLOW');
 assert.equal(resolveOrderedMainnetCapability(slow[0],slow),slow[0]);
 assert.equal(resolveOrderedMainnetCapability(fast[0],[slow[0],...fast]),null);
 assert.equal(resolveOrderedMainnetCapability(fast[0],[...slow,...fast]),fast[0]);
 assert.equal(resolveOrderedMainnetCapability(eurc[0],[...slow,fast[0],...eurc]),null);
 assert.equal(resolveOrderedMainnetCapability(other,[...slow,...fast,...eurc.slice(0,3),other]),null);
 assert.equal(resolveOrderedMainnetCapability(other,[...slow,...fast,...eurc,other]),other);
 const v1:ExecutionRoute={asset:'USDC',source:0,destination:4,protocol:'CCTP_V1',speed:'SLOW'};
 assert.equal(rolloutStage(v1),null);assert.equal(rolloutStage({...v1,source:4,destination:0,speed:'FAST'}),null);
 assert.equal(rolloutStage({...v1,source:4,destination:0}),4);
});

test('public endpoint fallback is limited to transport failures, never mismatched contract or chain evidence',()=>{
 assert.equal(isPublicRpcUnavailable(new Error('RPC Request failed. You reached Public endpoint rate limit')),true);
 assert.equal(isPublicRpcUnavailable(new Error('The request took too long to respond.')),true);
 for(const reason of ['RPC chain mismatch','Endpoint configuration mismatch','Independent endpoint observations disagree','Unresolved EIP-1967 implementation'])assert.equal(isPublicRpcUnavailable(new Error(reason)),false);
});
