import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as sdk from '@circle-fin/bridge-kit';
import {getAddress} from 'viem';
import {usdcEvmDomains,documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {evmSdkChains} from '../src/protocol/evmRoute';
import {validateRecoveryRoute} from '../src/protocol/recoveryPolicy';
test('all 25 EVM candidate mappings align with installed SDK native USDC and V2 contracts',()=>{
 assert.equal(usdcEvmDomains.length,25);
 const candidates=Object.values(sdk).filter((x:any)=>x&&typeof x==='object'&&x.type==='evm'&&x.isTestnet===false&&x.cctp?.contracts?.v2) as any[];
 for(const domain of usdcEvmDomains){
  const row=documentedUsdcNetwork(domain),chain=candidates.find(x=>x.cctp.domain===domain);
  assert.ok(chain);assert.equal(row.chainId,chain.chainId);assert.equal(row.chain,evmSdkChains[domain]);assert.equal(row.token,getAddress(chain.usdcAddress.toLowerCase()));
  assert.equal(getAddress(row.tokenMessenger),getAddress(chain.cctp.contracts.v2.tokenMessenger));assert.equal(getAddress(row.messageTransmitter),getAddress(chain.cctp.contracts.v2.messageTransmitter));
  assert.equal(row.executionEnabled,false);
  for(const endpoint of row.urls){const url=new URL(endpoint);assert.equal(url.protocol,'https:');assert.equal(url.search,'');assert.equal(url.username,'');assert.equal(url.password,'');}
 }
 for(const domain of [4,5,8,9,17,25,27,999,'6'])assert.throws(()=>documentedUsdcNetwork(domain));
});
test('all distinct EVM pairs bind exact documented native token and chain ID; no authorization',()=>{
 for(const a of usdcEvmDomains)for(const b of usdcEvmDomains){
  const src=documentedUsdcNetwork(a),dst=documentedUsdcNetwork(b);
  const input={sourceChainId:src.chainId,destinationChainId:dst.chainId,sourceTransmitter:src.messageTransmitter,destinationTransmitter:dst.messageTransmitter,destinationToken:dst.token,expected:{sourceDomain:a,destinationDomain:b,burnToken:src.token}} as Parameters<typeof validateRecoveryRoute>[0];
  if(a===b){assert.throws(()=>validateRecoveryRoute(input));continue;}
  assert.equal(validateRecoveryRoute(input).executionEnabled,false);
  assert.throws(()=>validateRecoveryRoute({...input,sourceChainId:999999}));
  assert.throws(()=>validateRecoveryRoute({...input,destinationToken:'0x'+'0'.repeat(40) as `0x${string}`}));
 }
});
