import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateChainstackArchiveUrl,settlementReceiptClients,safeArchiveError} from '../src/protocol/cctpxDestinationRpc';
const fake='https://ethereum-mainnet.core.chainstack.com/test-token-not-secret';
test('user-owned archive endpoint is constrained to HTTPS Chainstack and two distinct peers',()=>{
 assert.equal(validateChainstackArchiveUrl(fake),fake);
 assert.equal(settlementReceiptClients(0,{ethereum:fake}).clients.length,2);
 for(const url of ['https://evil.example/x','http://ethereum-mainnet.core.chainstack.com/x','https://chainstack.com.evil.example/x','https://user:pass@chainstack.com/x','https://chainstack.com/x#secret','https://chainstack.com/'])assert.throws(()=>validateChainstackArchiveUrl(url));
});
test('private endpoint RPC errors never expose the supplied URL or token',()=>{
 const e=safeArchiveError(Error('HTTP request failed: '+fake+' token test-token-not-secret'),{ethereum:fake});
 assert.doesNotMatch(e.message,/test-token-not-secret|https:/);
});
