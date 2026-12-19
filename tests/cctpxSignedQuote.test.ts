import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeAbiParameters,parseAbiParameters,type Hex} from 'viem';
import {decodeCctpxSignedQuote} from '../src/protocol/cctpxSignedQuote';
const schema=parseAbiParameters('((string quoteType, bytes32 quoteArgsHash, uint256 amount)[] items, uint256 expiry, address feeToken, uint256 nonce, bytes signature) quote');
const item={quoteType:'PRE_FINALITY',quoteArgsHash:('0x'+'11'.repeat(32)) as Hex,amount:123n};
const quote={items:[item],expiry:2000000000n,feeToken:'0x0000000000000000000000000000000000000000' as const,nonce:0n,signature:('0x'+'22'.repeat(65)) as Hex};
const encode=(q=quote)=>('0x01'+encodeAbiParameters(schema,[q]).slice(2)) as Hex;
test('decodes fee units without authorizing destination deductions',()=>{
 const q=decodeCctpxSignedQuote(encode());
 assert.equal(q.items[0].amount,123n);
 assert.equal(q.feeToken,quote.feeToken);
 assert.equal(q.signatureVerified,false);
 assert.equal(q.destinationFeeAuthorized,false);
});
test('rejects unsupported version, malformed tail and duplicate types',()=>{
 for(const blob of [('0x02'+encode().slice(4)) as Hex,'0x01' as Hex,(encode()+'00') as Hex,encode({...quote,items:[item,item]}),encode({...quote,nonce:1n}),encode({...quote,expiry:2n<<248n}),encode({...quote,signature:'0x12'})]){
 assert.throws(()=>decodeCctpxSignedQuote(blob));
 }
});
