import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts';
import {mainnetRecoveryAuthorizationMessage,verifyMainnetRecoveryAuthorization} from '../src/protocol/mainnetRecoveryAuthorization';
import type {Hex} from 'viem';
test('recovery signature binds source hash and remains inspection only',async()=>{
 const account=privateKeyToAccount(generatePrivateKey());
 const intent={sourceDomain:6,destinationDomain:0,sender:account.address,recipient:account.address,burnToken:account.address,destinationToken:account.address,amount:1000000n};
 const hash=('0x'+'11'.repeat(32)) as Hex,other=('0x'+'22'.repeat(32)) as Hex;
 const expiry=Math.floor(Date.now()/1000)+600;
 const signature=await account.signMessage({message:mainnetRecoveryAuthorizationMessage(intent,'transfer-1',hash,expiry)});
 assert.equal((await verifyMainnetRecoveryAuthorization(intent,'transfer-1',hash,expiry,signature)).executionEnabled,false);
 await assert.rejects(verifyMainnetRecoveryAuthorization(intent,'transfer-1',other,expiry,signature));
 await assert.rejects(verifyMainnetRecoveryAuthorization(intent,'transfer-2',hash,expiry,signature));
 await assert.rejects(verifyMainnetRecoveryAuthorization({...intent,amount:2n},'transfer-1',hash,expiry,signature));
 await assert.rejects(verifyMainnetRecoveryAuthorization(intent,'transfer-1',hash,1,signature));
});
