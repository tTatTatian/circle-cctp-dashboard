import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {EIP1193Provider} from 'viem';
import {testnetProvider,switchToBaseSepolia} from '../src/protocol/testnetProvider';
test('reject mainnet switching without forwarding request',async()=>{
 let calls=0;
 const provider={request:async()=>{calls++;}} as unknown as EIP1193Provider;
 await assert.rejects(testnetProvider(provider).request({method:'wallet_switchEthereumChain',params:[{chainId:'0x1'}]}));
 assert.equal(calls,0);
});
test('add missing Base Sepolia and retry switch',async()=>{
 const calls:string[]=[];let added=false;
 const provider={request:async({method}:{method:string})=>{calls.push(method);if(method==='wallet_switchEthereumChain'&&!added)throw {code:4902};if(method==='wallet_addEthereumChain')added=true;if(method==='eth_chainId')return '0x14a34';return null;}} as unknown as EIP1193Provider;
 await switchToBaseSepolia(provider);
 assert.deepEqual(calls,['wallet_switchEthereumChain','wallet_addEthereumChain','wallet_switchEthereumChain','eth_chainId']);
});
test('reject mismatched source chain',async()=>{
 const provider={request:async({method}:{method:string})=>method==='eth_chainId'?'0x1':null} as unknown as EIP1193Provider;
 await assert.rejects(switchToBaseSepolia(provider),/Source network mismatch/);
});
