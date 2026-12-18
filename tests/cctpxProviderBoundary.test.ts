import test from 'node:test';
import assert from 'node:assert/strict';
import type {EIP1193Provider} from 'viem';
import {readOnlyRecoveryProvider} from '../src/protocol/cctpxReadOnlyProvider';
test('recovery exposes only restricted request interface',async()=>{
 const calls:string[]=[];
 const raw={request:async({method}:{method:string})=>{calls.push(method);return '0x1';},send:()=>{throw Error('legacy send');},sendAsync:()=>{throw Error('legacy sendAsync');}};
 const provider=readOnlyRecoveryProvider(raw as unknown as EIP1193Provider);
 assert.equal(Reflect.get(provider,'send'),undefined);
 assert.equal(Reflect.get(provider,'sendAsync'),undefined);
 assert.equal(Object.isFrozen(provider),true);
 assert.equal(await provider.request({method:'eth_chainId'}),'0x1');
 for(const method of ['eth_sendTransaction','eth_sendRawTransaction','personal_sign','wallet_sendCalls','eth_signTypedData_v4']){
  await assert.rejects(async()=>Reflect.apply(provider.request,provider,[{method}]),/prohibited/);
 }
 assert.deepEqual(calls,['eth_chainId']);
});
