import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeFunctionData,type Hex} from 'viem';
import {bindDirectUsdcIntent,directBurnAbi,forwardBurnAbi,usdcForwardHook} from '../src/protocol/usdcV2Intent';
const address=(x:string)=>('0x'+x.repeat(40)) as Hex;
const word=(x:string)=>('0x'+x.padStart(64,'0')) as Hex;
const expected={sourceDomain:6,destinationDomain:0,amount:1000n,wallet:address('1'),recipient:address('2'),burnToken:address('3'),sourceMessenger:address('4'),destinationMessenger:address('5'),speed:'FAST' as const};
const args=[1000n,0,word(expected.recipient.slice(2)),expected.burnToken,word('0'),20n,1000] as const;
const tx={from:expected.wallet,to:expected.sourceMessenger,input:encodeFunctionData({abi:directBurnAbi,args})};
const fields=[['1',8],['6',8],['0',8],['1',64],[expected.sourceMessenger.slice(2),64],[expected.destinationMessenger.slice(2),64],['0',64],['3e8',8],['7d0',8],['1',8],[expected.burnToken.slice(2),64],[expected.recipient.slice(2),64],['3e8',64],[expected.wallet.slice(2),64],['14',64],['a',64],['0',64]] as const;
const message=('0x'+fields.map(([v,n])=>v.padStart(n,'0')).join('')) as Hex;
test('direct USDC calldata and immutable message bind the full recorded intent',()=>{assert.equal(bindDirectUsdcIntent(tx,message,expected).feeExecuted,10n);assert.equal(bindDirectUsdcIntent(tx,message,expected).executionEnabled,false)});
test('reject mismatched wallet, target, speed, recipient, fee cap, sender, destination caller and hooks',()=>{
 for(const changes of [{wallet:address('9')},{recipient:address('9')},{speed:'SLOW' as const},{destinationMessenger:address('9')},{amount:999n}])assert.throws(()=>bindDirectUsdcIntent(tx,message,{...expected,...changes}));
 for(const [start,end,value] of [[218,282,'1'],[498,562,'9'],[562,626,'15'],[626,690,'15'],[26,90,'0'],[290,298,'1']] as const)assert.throws(()=>bindDirectUsdcIntent(tx,('0x'+message.slice(2,start)+value.padStart(end-start,'0')+message.slice(end)) as Hex,expected));
 assert.throws(()=>bindDirectUsdcIntent({...tx,to:address('9')},message,expected));assert.throws(()=>bindDirectUsdcIntent({...tx,input:(tx.input+'00') as Hex},message,expected));assert.throws(()=>bindDirectUsdcIntent(tx,(message+'00') as Hex,expected));
});

test('automatic delivery binds only the exact Circle forwarding frame in calldata and attestation',()=>{
 const forwarded={...expected,delivery:'forward' as const};
 const call={...tx,input:encodeFunctionData({abi:forwardBurnAbi,args:[...args,usdcForwardHook]})};
 const msg=(message+usdcForwardHook.slice(2)) as Hex;
 assert.equal(bindDirectUsdcIntent(call,msg,forwarded).feeExecuted,10n);
 assert.throws(()=>bindDirectUsdcIntent(call,msg,expected));
 assert.throws(()=>bindDirectUsdcIntent(call,message,forwarded));
 assert.throws(()=>bindDirectUsdcIntent({...call,input:encodeFunctionData({abi:forwardBurnAbi,args:[...args,'0x1234']})},msg,forwarded));
 assert.throws(()=>bindDirectUsdcIntent(call,(msg.slice(0,-2)+'01') as Hex,forwarded));
});
