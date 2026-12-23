import {test} from 'node:test';import assert from 'node:assert/strict';
import {mergeUsdcFeePreview} from '../src/protocol/usdcQuoteFallback';
test('USDC fallback preserves complete wallet estimate and labels only missing mode as protocol-only',()=>{
 const standard={protocolFees:[{amount:'0'}],networkGas:[{fees:'0.01'}]};
 const r=mergeUsdcFeePreview({standard,fast:{unavailable:'RPC unavailable'}},{standard:{minimumFeeBps:0},fast:{minimumFeeBps:1}});
 assert.equal(r.standard,standard);assert.deepEqual(r.fast,{minimumFeeBps:1,protocolOnly:true,sdkUnavailable:'RPC unavailable'});
});
test('missing fee and unsupported fast remain unavailable and never become zero gas',()=>{
 const r=mergeUsdcFeePreview({standard:{unavailable:'SDK unavailable'},fast:{unavailable:'Unsupported'}},{standard:{unavailable:'No fee'},fast:{unavailable:'Unsupported'}});
 assert.deepEqual(r.standard,{unavailable:'No fee',protocolOnly:true,sdkUnavailable:'SDK unavailable'});assert.equal('networkGas' in r.fast,false);
});
