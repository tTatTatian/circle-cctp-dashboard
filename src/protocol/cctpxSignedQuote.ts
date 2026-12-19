import {decodeAbiParameters,encodeAbiParameters,parseAbiParameters,type Hex} from 'viem';
// Verified IFeeManager.Quote and SignedQuoteLib, CI 50500451252.
// Decoding alone does not authenticate the signature or authorize a destination fee.
const schema=parseAbiParameters('((string quoteType, bytes32 quoteArgsHash, uint256 amount)[] items, uint256 expiry, address feeToken, uint256 nonce, bytes signature) quote');
export function decodeCctpxSignedQuote(blob:Hex){
 if(!/^0x01(?:[0-9a-fA-F]{2})+$/.test(blob)||blob.length<708)throw Error('Unsupported signed quote encoding');
 const tail=('0x'+blob.slice(4)) as Hex;
 const [quote]=decodeAbiParameters(schema,tail);
 if(encodeAbiParameters(schema,[quote]).toLowerCase()!==tail.toLowerCase())throw Error('Noncanonical signed quote');
 if(quote.signature.length!==132||quote.nonce!==0n||quote.items.length>256||quote.expiry>>248n>1n)throw Error('Unsupported signed quote fields');
 if(new Set(quote.items.map(item=>item.quoteType)).size!==quote.items.length)throw Error('Ambiguous fee items');
 return {...quote,signatureVerified:false as const,destinationFeeAuthorized:false as const};
}
