import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {EIP1193Provider} from 'viem';
import {quoteOnlyProvider} from '../src/protocol/quoteOnlyProvider';
test('fee preview permits account access and reads but blocks wallet mutation and signing',async()=>{
 const methods:string[]=[];const provider=quoteOnlyProvider({request:async({method}:{method:string})=>{methods.push(method);return []}} as unknown as EIP1193Provider);
 const request=provider.request as (args:{method:string})=>Promise<unknown>;
 for(const method of ['eth_requestAccounts','eth_accounts','eth_call','eth_estimateGas','eth_feeHistory'])await request({method});
 for(const method of ['eth_sendTransaction','eth_sendRawTransaction','wallet_sendCalls','eth_sign','personal_sign','eth_signTypedData_v4','wallet_switchEthereumChain','wallet_addEthereumChain','unknown'])assert.throws(()=>request({method}),/prohibited/);
 assert.equal(methods.length,5);
});
