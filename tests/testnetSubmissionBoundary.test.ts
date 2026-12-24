import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeFunctionData,parseAbi,type Hex,type EIP1193Provider} from 'viem';
import {createTestnetSubmissionBoundary,TESTNET_USDC,TESTNET_MESSENGER,TESTNET_TRANSMITTER,testnetReceiveAbi} from '../src/protocol/testnetSubmissionBoundary';
import {directBurnAbi} from '../src/protocol/usdcV2Intent';
const wallet=('0x'+'1'.repeat(40)) as Hex;
const word=(x:string)=>('0x'+x.padStart(64,'0')) as Hex;
const hash=('0x'+'a'.repeat(64)) as Hex;
const burn=encodeFunctionData({abi:directBurnAbi,args:[1000000n,0,word(wallet.slice(2)),TESTNET_USDC,word('0'),20n,1000]});
const fields=[['1',8],['6',8],['0',8],['1',64],[TESTNET_MESSENGER.slice(2),64],[TESTNET_MESSENGER.slice(2),64],['0',64],['3e8',8],['7d0',8],['1',8],[TESTNET_USDC.slice(2),64],[wallet.slice(2),64],['f4240',64],[wallet.slice(2),64],['14',64],['a',64],['0',64]] as const;
const message=('0x'+fields.map(([v,n])=>v.padStart(n,'0')).join('')) as Hex;
const attestation='0x1234' as const;
const mint=encodeFunctionData({abi:testnetReceiveAbi,args:[message,attestation]});
const approve=encodeFunctionData({abi:parseAbi(['function approve(address spender,uint256 amount) returns (bool)']),args:[TESTNET_MESSENGER,1000000n]});
const request=(to:string,data:Hex)=>({method:'eth_sendTransaction',params:[{from:wallet,to,data,value:'0x0'}]});
function setup(result:()=>unknown=()=>hash){
 let chain=84532;let sent=0;let held=false;let rejected=false;const recorded:string[]=[];
 const raw={request:async({method}:{method:string})=>{if(method==='eth_chainId')return '0x'+chain.toString(16);if(method==='eth_accounts')return [wallet];if(method==='eth_sendTransaction'){sent++;return result();}throw Error('unexpected RPC '+method);}} as unknown as EIP1193Provider;
 const boundary=createTestnetSubmissionBoundary(raw,{wallet,amount:1000000n,speed:'FAST'},{attestation:async h=>{assert.equal(h,hash);return {message,attestation};},reserveMint:()=>{assert.equal(held,false);held=true;return()=>{rejected=true;held=false;};},record:(side,h)=>{recorded.push(side+':'+h);}});
 const send=boundary.provider.request as (args:{method:string;params?:unknown})=>Promise<unknown>;
 return {boundary,send,chain:(n:number)=>{chain=n;},sent:()=>sent,recorded,held:()=>held,rejected:()=>rejected};
}
test('no send before journal activation, no batch or arbitrary sign, wrong chain or changed recipient blocked',async()=>{
 const x=setup();await assert.rejects(x.send(request(TESTNET_MESSENGER,burn)),/not authorized/);x.boundary.activate();
 for(const method of ['wallet_sendCalls','eth_sendRawTransaction','eth_signTransaction','personal_sign','eth_signTypedData_v4','wallet_addEthereumChain'])await assert.rejects(x.send({method}),/prohibited/);
 x.chain(1);await assert.rejects(x.send(request(TESTNET_MESSENGER,burn)),/chain/);x.chain(84532);
 await assert.rejects(x.send(request(TESTNET_MESSENGER,encodeFunctionData({abi:directBurnAbi,args:[1000001n,0,word(wallet.slice(2)),TESTNET_USDC,word('0'),20n,1000]}))),/mismatch/);
 await assert.rejects(x.send(request(wallet,burn)),/Unsupported/);assert.equal(x.sent(),0);
});
test('raw approval and exact burn hash capture; duplicate burns and mint before burn blocked; exact mint reserved',async()=>{
 const x=setup();x.boundary.activate();x.chain(11155111);await assert.rejects(x.send(request(TESTNET_TRANSMITTER,mint)));x.chain(84532);
 await x.send(request(TESTNET_USDC,approve));await x.send(request(TESTNET_MESSENGER,burn));assert.deepEqual(x.recorded,['sourceTx:'+hash]);await assert.rejects(x.send(request(TESTNET_MESSENGER,burn)),/Repeated/);
 x.chain(11155111);await assert.rejects(x.send(request(TESTNET_TRANSMITTER,encodeFunctionData({abi:testnetReceiveAbi,args:[message,'0x5678']}))),/fresh Circle/);
 await x.send(request(TESTNET_TRANSMITTER,mint));assert.equal(x.held(),true);assert.deepEqual(x.recorded,['sourceTx:'+hash,'destinationTx:'+hash]);
 await assert.rejects(x.send(request(TESTNET_TRANSMITTER,mint)),/Repeated/);x.boundary.close();await assert.rejects(x.send(request(TESTNET_TRANSMITTER,mint)),/not authorized/);assert.equal(x.sent(),3);
});
test('raw rejection can cancel without a burn; unknown loss is sticky and blocks all future submissions',async()=>{
 for(const code of [4001,-32000,undefined]){
  const x=setup(()=>{throw Object.assign(Error('wallet error'),{code});});x.boundary.activate();await assert.rejects(x.send(request(TESTNET_MESSENGER,burn)),/wallet error/);assert.equal(x.boundary.canCancel(),code===4001);await assert.rejects(x.send(request(TESTNET_MESSENGER,burn)));assert.equal(x.sent(),1);
 }
 const malformed=setup(()=>null);malformed.boundary.activate();await assert.rejects(malformed.send(request(TESTNET_MESSENGER,burn)),/valid transaction hash/);assert.equal(malformed.boundary.canCancel(),false);await assert.rejects(malformed.send(request(TESTNET_USDC,approve)),/unresolved/);
});
test('parallel burn attempts cannot race, and rejection after an approval can cancel when no burn accepted',async()=>{
 let finish!:(value:unknown)=>void;const x=setup(()=>new Promise(resolve=>{finish=resolve;}));x.boundary.activate();
 const first=x.send(request(TESTNET_MESSENGER,burn));await assert.rejects(x.send(request(TESTNET_MESSENGER,burn)),/not authorized/);while(!finish)await new Promise(r=>setTimeout(r,0));finish(hash);await first;assert.equal(x.sent(),1);
 let count=0;const y=setup(()=>{if(++count===1)return hash;throw Object.assign(Error('rejected'),{code:4001});});y.boundary.activate();await y.send(request(TESTNET_USDC,approve));await assert.rejects(y.send(request(TESTNET_MESSENGER,burn)),/rejected/);assert.equal(y.boundary.canCancel(),true);
});
test('mint rejection releases only its reservation; ambiguous response remains locked',async()=>{
 for(const code of [4001,-32000]){let count=0;const x=setup(()=>{if(++count===1)return hash;throw Object.assign(Error('mint failure'),{code});});x.boundary.activate();await x.send(request(TESTNET_MESSENGER,burn));x.chain(11155111);await assert.rejects(x.send(request(TESTNET_TRANSMITTER,mint)),/mint failure/);assert.equal(x.held(),code!==4001);assert.equal(x.rejected(),code===4001);assert.equal(x.boundary.canCancel(),false);}
});
