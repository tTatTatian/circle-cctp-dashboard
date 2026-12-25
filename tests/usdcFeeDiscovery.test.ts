import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseUsdcFees,discoverUsdcProtocolFees} from '../src/protocol/usdcFeeDiscovery';
test('standard and fast fee entries are distinct; missing or duplicate does not mean zero',()=>{
 const entries=[{finalityThreshold:2000,minimumFee:0},{finalityThreshold:1000,minimumFee:1.3}];
 assert.deepEqual(parseUsdcFees(entries,true),{standard:{minimumFeeBps:0},fast:{minimumFeeBps:1.3}});
 assert.ok('unavailable' in parseUsdcFees(entries,false).fast);
 assert.ok('unavailable' in parseUsdcFees([entries[1]],true).standard);
 assert.ok('unavailable' in parseUsdcFees([...entries,entries[1]],true).fast);
 assert.ok('unavailable' in parseUsdcFees([{finalityThreshold:2000,minimumFee:'0'}],true).standard);
 assert.throws(()=>parseUsdcFees({},true));
});
test('legacy, same-chain and unknown route rejected without fetching',async()=>{
 for(const [s,d] of [[4,0],[0,4],[0,0],[999,0]])await assert.rejects(()=>discoverUsdcProtocolFees(s,d),/No V2/);
});

test('forwarding consumes exact micro-USDC fee, never assumes missing fee is zero',()=>{
 const rows=[{finalityThreshold:2000,minimumFee:0,forwardFee:{med:'123456'}},{finalityThreshold:1000,minimumFee:1.3,forwardFee:{med:654321}}];
 assert.deepEqual(parseUsdcFees(rows,true,true),{standard:{minimumFeeBps:0,forwardFeeUnits:'123456'},fast:{minimumFeeBps:1.3,forwardFeeUnits:'654321'}});
 assert.ok('unavailable' in parseUsdcFees([{finalityThreshold:2000,minimumFee:0}],true,true).standard);
 assert.ok('unavailable' in parseUsdcFees([{finalityThreshold:2000,minimumFee:0,forwardFee:{med:1.1}}],true,true).standard);
});
