import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eurcDestinationRanges} from '../src/protocol/eurcDirectDestinationDiscovery';
test('destination search covers exact consecutive ranges of 500 blocks',()=>{
 assert.deepEqual(eurcDestinationRanges(2000n,1200),[{fromBlock:1501n,toBlock:2000n},{fromBlock:1001n,toBlock:1500n},{fromBlock:801n,toBlock:1000n}]);
 assert.deepEqual(eurcDestinationRanges(10n,2000),[{fromBlock:0n,toBlock:10n}]);
 assert.throws(()=>eurcDestinationRanges(10n,10001),/10,000/);
});
