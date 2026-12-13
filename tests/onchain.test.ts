import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectContracts} from '../src/protocol/onchain.ts';
const address='0x1111111111111111111111111111111111111111' as const;
test('inspect deployed bytecode',async()=>assert.equal((await inspectContracts({getChainId:async()=>8453,getBytecode:async()=> '0x6000'},8453,[address])).length,1));
test('reject wrong chain and absent bytecode',async()=>{await assert.rejects(inspectContracts({getChainId:async()=>1,getBytecode:async()=> '0x6000'},8453,[address]));await assert.rejects(inspectContracts({getChainId:async()=>8453,getBytecode:async()=> '0x'},8453,[address]));});
