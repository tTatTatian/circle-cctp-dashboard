import {test} from 'node:test';
import assert from 'node:assert/strict';
import {privateKeyToAccount} from 'viem/accounts';
import {authorizationMessage,verifyIntentAuthorization} from '../src/protocol/intentAuthorization.ts';
const account=privateKeyToAccount('0x'+'01'.padStart(64,'0') as `0x${string}`);
const intent={sourceDomain:6,destinationDomain:0,sender:account.address,recipient:account.address,burnToken:account.address,destinationToken:account.address,amount:1000000n};
test('signature binds intent and transfer identifier',async()=>{const expiry=Math.floor(Date.now()/1000)+600;const signature=await account.signMessage({message:authorizationMessage(intent,'test',expiry)});assert.equal((await verifyIntentAuthorization(intent,'test',expiry,signature)).inspectionOnly,true);await assert.rejects(verifyIntentAuthorization({...intent,amount:2n},'test',expiry,signature));await assert.rejects(verifyIntentAuthorization(intent,'other',expiry,signature));await assert.rejects(verifyIntentAuthorization(intent,'test',1,signature));});
