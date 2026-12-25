import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeFunctionData,parseAbi,getAddress,pad,type Hex} from 'viem';
import {conventionalUsdcRoute,conventionalRecoveryRoute,conventionalRecords,validateConventionalCalldata,requireAgreement,type ConventionalReview} from '../src/protocol/conventionalCctp';
import {mainnetDirectBurnPlan} from '../src/protocol/mainnetV2Preflight';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {directBurnAbi} from '../src/protocol/usdcV2Intent';
const wallet=getAddress('0x1111111111111111111111111111111111111111'),other=getAddress('0x2222222222222222222222222222222222222222');
const review:ConventionalReview={source:6,destination:0,speed:'FAST',wallet,amount:'1234567.123456',maxFee:'123456',createdAt:Date.now()};
const units=1234567123456n;
const src=documentedUsdcNetwork(6),dst=documentedUsdcNetwork(0);
test('both speeds and directions authorized by conventional policy; no other route',()=>{
 for(const [source,destination] of [[0,6],[6,0]])for(const speed of ['FAST','SLOW'] as const)assert.equal(conventionalUsdcRoute({asset:'USDC',protocol:'CCTP_V2',source,destination,speed}),true);
 for(const r of [{asset:'EURC',protocol:'CCTPX' as const,source:6,destination:0,speed:'FAST' as const},{asset:'USDC',protocol:'CCTP_V2' as const,source:6,destination:7,speed:'SLOW' as const},{asset:'USDC',protocol:'CCTP_V2' as const,source:6,destination:6,speed:'SLOW' as const}])assert.equal(conventionalUsdcRoute(r),false);
});
test('exact amount approval, only hardcoded Circle spender and native USDC',()=>{
 const abi=parseAbi(['function approve(address,uint256) returns (bool)']);
 const encode=(spender:typeof wallet,amount:bigint)=>encodeFunctionData({abi,args:[spender,amount]});
 assert.doesNotThrow(()=>validateConventionalCalldata(review,'approval',6,src.token,encode(src.tokenMessenger,units)));
 for(const [to,spender,amount] of [[src.token,src.tokenMessenger,2n**256n-1n],[src.token,other,units],[other,src.tokenMessenger,units],[src.token,src.tokenMessenger,units+1n]] as const)assert.throws(()=>validateConventionalCalldata(review,'approval',6,to,encode(spender,amount)));
 assert.throws(()=>validateConventionalCalldata(review,'approval',0,src.token,encode(src.tokenMessenger,units)));
});
test('calldata binds wallet recipient, destination, token, speed, exact amount and reviewed fee',()=>{
 const {tx}=mainnetDirectBurnPlan(6,0,wallet,units,'FAST',123456n);
 assert.doesNotThrow(()=>validateConventionalCalldata(review,'burn',6,src.tokenMessenger,tx.input));
 const encode=(recipient:typeof wallet,domain:number,fee:bigint,speed:number,amount:bigint)=>encodeFunctionData({abi:directBurnAbi,args:[amount,domain,pad(recipient,{size:32}),src.token,pad('0x0000000000000000000000000000000000000000',{size:32}),fee,speed]});
 for(const data of [encode(other,0,123456n,1000,units),encode(wallet,7,123456n,1000,units),encode(wallet,0,123457n,1000,units),encode(wallet,0,123456n,2000,units),encode(wallet,0,123456n,1000,units+1n)])assert.throws(()=>validateConventionalCalldata(review,'burn',6,src.tokenMessenger,data));
 assert.throws(()=>validateConventionalCalldata(review,'burn',0,src.tokenMessenger,tx.input));
 assert.throws(()=>validateConventionalCalldata(review,'burn',6,other,tx.input));
});
test('mint target and exact independently verified attestation bytes required',()=>{
 const message='0xabcd' as Hex,attestation='0x1234' as Hex;
 const input=encodeFunctionData({abi:parseAbi(['function receiveMessage(bytes,bytes) returns (bool)']),args:[message,attestation]});
 assert.doesNotThrow(()=>validateConventionalCalldata(review,'mint',0,dst.messageTransmitter,input,{message,attestation}));
 assert.throws(()=>validateConventionalCalldata(review,'mint',0,dst.messageTransmitter,input));
 assert.throws(()=>validateConventionalCalldata(review,'mint',0,other,input,{message,attestation}));
 assert.throws(()=>validateConventionalCalldata(review,'mint',0,dst.messageTransmitter,input,{message,attestation:'0x4321'}));
});
test('independent critical reads must agree; never silently fall back',()=>{
 assert.equal(requireAgreement([1n,1n]),1n);
 assert.throws(()=>requireAgreement([1n,2n]));
 assert.throws(()=>requireAgreement([1n]));
 assert.throws(()=>requireAgreement([{nonce:1,hash:'a'},{nonce:1,hash:'b'}]));
});

test('six-network recovery scope does not expand new transfer permissions',()=>{
 const domains=[0,1,2,3,6,7];
 for(const source of domains)for(const destination of domains){
 assert.equal(conventionalRecoveryRoute(source,destination),source!==destination);
 assert.equal(conventionalUsdcRoute({asset:'USDC',protocol:'CCTP_V2',source,destination,speed:'SLOW'}),(source===0&&destination===6)||(source===6&&destination===0));
 }
 assert.equal(conventionalRecoveryRoute(10,6),false);
 assert.equal(conventionalRecoveryRoute(6,10),false);
});
test('additional network history requires original burn hash and cannot resume source submission',()=>{
 const record={...review,source:7,destination:6,id:'recovery',phase:'mint',sourceHash:'0x'+'a'.repeat(64)};
 const read=(r:unknown)=>conventionalRecords({getItem:()=>JSON.stringify([r])});
 assert.equal(read(record).length,1);
 for(const invalid of [{...record,sourceHash:undefined},{...record,phase:'approval'},{...record,phase:'burn'},{...record,pending:'burn',pendingNonce:1},{...record,source:10}])assert.throws(()=>read(invalid));
});

test('automatic and manual USDC exact source calldata cannot be interchanged',()=>{
 const forward={...review,delivery:'forward' as const};
 const {tx}=mainnetDirectBurnPlan(6,0,wallet,units,'FAST',123456n,'forward');
 assert.doesNotThrow(()=>validateConventionalCalldata(forward,'burn',6,src.tokenMessenger,tx.input));
 assert.throws(()=>validateConventionalCalldata(review,'burn',6,src.tokenMessenger,tx.input));
 const manual=mainnetDirectBurnPlan(6,0,wallet,units,'FAST',123456n);
 assert.throws(()=>validateConventionalCalldata(forward,'burn',6,src.tokenMessenger,manual.tx.input));
});
