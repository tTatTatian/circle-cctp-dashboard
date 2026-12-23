import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as sdk from '@circle-fin/bridge-kit';
import {evmSdkChains} from '../src/protocol/evmRoute';
import {usdcV2Domains} from '../src/protocol/registry';
import {verifiedMainnetCapabilities} from '../src/protocol/executionCapabilities';
test('every official EVM candidate uses exact installed SDK identifier, not display name',()=>{
 const domains=new Set<number>(usdcV2Domains.map(x=>x.domain));
 const actual=Object.values(sdk).filter((x):x is {type:string;isTestnet:boolean;chain:string;cctp:{domain:number}}=>!!x&&typeof x==='object'&&'type' in x&&x.type==='evm'&&'isTestnet' in x&&x.isTestnet===false&&'cctp' in x&&!!x.cctp&&typeof x.cctp==='object'&&'domain' in x.cctp&&typeof x.cctp.domain==='number'&&domains.has(x.cctp.domain)&&'chain' in x&&typeof x.chain==='string');
 assert.deepEqual({...evmSdkChains},Object.fromEntries(actual.map(x=>[x.cctp.domain,x.chain])));
 assert.equal(Object.keys(evmSdkChains).length,25);assert.equal(verifiedMainnetCapabilities.length,0);
});
