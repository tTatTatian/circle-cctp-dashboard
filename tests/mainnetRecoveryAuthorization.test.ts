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

import {boundMainnetRecoveryMessage,verifyBoundMainnetRecoveryAuthorization} from '../src/protocol/mainnetRecoveryAuthorization';
test('versioned recovery signature rejects speed, fee and legacy substitution',async()=>{
 const account=privateKeyToAccount(generatePrivateKey());
 const intent={sourceDomain:6,destinationDomain:0,sender:account.address,recipient:account.address,burnToken:account.address,destinationToken:account.address,amount:1000000n};
 const hash=('0x'+'11'.repeat(32)) as Hex;
 const expiry=Math.floor(Date.now()/1000)+600;
 const policy={speed:'SLOW',maxFee:100n} as const;
 const signature=await account.signMessage({message:boundMainnetRecoveryMessage(intent,'transfer-1',hash,expiry,policy)});
 const verify=(p:Parameters<typeof verifyBoundMainnetRecoveryAuthorization>[4],sig=signature)=>verifyBoundMainnetRecoveryAuthorization(intent,'transfer-1',hash,expiry,p,sig);
 assert.equal((await verify(policy)).executionEnabled,false);
 await assert.rejects(verify({...policy,speed:'FAST'}));
 await assert.rejects(verify({...policy,maxFee:101n}));
 await assert.rejects(verify({...policy,maxFee:-1n}));
 await assert.rejects(verify({...policy,maxFee:intent.amount}));
 const legacy=await account.signMessage({message:mainnetRecoveryAuthorizationMessage(intent,'transfer-1',hash,expiry)});
 await assert.rejects(verify(policy,legacy));
});
