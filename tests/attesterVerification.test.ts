import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keccak256} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {verifyAttesterSignatures} from '../src/protocol/attesterVerification.ts';
// Public synthetic test key, never funded or used for transactions.
const account=privateKeyToAccount('0x'+'01'.padStart(64,'0') as `0x${string}`);
const message='0x1234' as const;
test('valid raw digest signature',async()=>{const signature=await account.sign({hash:keccak256(message)});assert.deepEqual(await verifyAttesterSignatures(message,signature,[account.address],1),[account.address]);await assert.rejects(verifyAttesterSignatures('0x1235',signature,[account.address],1));await assert.rejects(verifyAttesterSignatures(message,signature,[account.address],2));});
test('malformed attestation rejected',async()=>{await assert.rejects(verifyAttesterSignatures(message,'0x12',[account.address],1));});
