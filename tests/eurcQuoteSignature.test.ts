import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeAbiParameters,parseAbiParameters,zeroAddress,zeroHash,type Hex} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {eurcQuoteDomain,eurcQuoteTypes,recoverEurcQuoteSigner} from '../src/protocol/eurcQuoteSignature';
// Public deterministic test-only key; no transactions or funded account.
const account=privateKeyToAccount(('0x'+'01'.repeat(32)) as Hex);
const q={items:[{quoteType:'PROTOCOL',quoteArgsHash:zeroHash,amount:1n}],expiry:2000000000n,feeToken:zeroAddress,nonce:0n};
const schema=parseAbiParameters('((string quoteType, bytes32 quoteArgsHash, uint256 amount)[] items,uint256 expiry,address feeToken,uint256 nonce,bytes signature) quote');
async function fixture(){
 const signature=await account.signTypedData({domain:eurcQuoteDomain(6),types:eurcQuoteTypes,primaryType:'Quote',message:q});
 const encode=(message:typeof q,sig:Hex=signature)=>('0x01'+encodeAbiParameters(schema,[{...message,signature:sig}]).slice(2)) as Hex;
 return {encode,signature};
}
test('signature binds fee quote and source chain exactly',async()=>{
 const {encode}=await fixture();
 assert.equal(await recoverEurcQuoteSigner(6,encode(q)),account.address);
 assert.notEqual(await recoverEurcQuoteSigner(0,encode(q)),account.address);
 assert.notEqual(await recoverEurcQuoteSigner(6,encode({...q,expiry:q.expiry+1n})),account.address);
});
test('signature rejects high-S and invalid recovery byte',async()=>{
 const {encode,signature}=await fixture();
 const high=('0x'+signature.slice(2,66)+'ff'.repeat(32)+'1b') as Hex;
 await assert.rejects(()=>recoverEurcQuoteSigner(6,encode(q,high)),/Noncanonical/);
 await assert.rejects(()=>recoverEurcQuoteSigner(6,encode(q,(signature.slice(0,-2)+'00') as Hex)),/Noncanonical/);
});
