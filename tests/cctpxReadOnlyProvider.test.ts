import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recoveryRpcAllowed} from '../src/protocol/cctpxReadOnlyProvider';
test('recovery wallet denies signing and submission by default',()=>{
 for(const method of ['eth_sendTransaction','eth_sendRawTransaction','wallet_sendCalls','personal_sign','eth_signTypedData_v4','eth_sign','wallet_switchEthereumChain','unknown'])assert.equal(recoveryRpcAllowed(method),false);
 for(const method of ['eth_getTransactionReceipt','wallet_getCallsStatus','eth_call','eth_chainId'])assert.equal(recoveryRpcAllowed(method),true);
});
