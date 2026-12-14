import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveExecutionCapability,verifiedMainnetCapabilities,type VerifiedCapability} from '../src/protocol/executionCapabilities';
const c:VerifiedCapability={asset:'USDC',source:6,destination:0,protocol:'CCTP_V2',speed:'FAST',adapterId:'fixture',registryVerified:true,walletVerified:true,recoveryVerified:true,receiptVerified:true,regressionVerified:true};
test('only exact verified route can execute',()=>{
 assert.equal(resolveExecutionCapability(c,[c]),c);
 for(const route of [{...c,asset:'EURC'},{...c,destination:7},{...c,speed:'SLOW' as const},{...c,source:0}])assert.equal(resolveExecutionCapability(route,[c]),null);
 assert.equal(resolveExecutionCapability(c,[{...c,recoveryVerified:false}]),null);
 assert.equal(resolveExecutionCapability(c,[c,c]),null);
 assert.equal(resolveExecutionCapability(c,verifiedMainnetCapabilities),null);
});
