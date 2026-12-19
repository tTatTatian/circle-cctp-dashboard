import {encodeAbiParameters,keccak256,parseAbiParameters,zeroAddress} from 'viem';
import {decodeCctpxSignedQuote} from './cctpxSignedQuote';
import {decodeCctpxDirectTransfer} from './cctpxDecoder';
// Verified FeeUtils.sol, CI 50500878787: pre-finality is paid in native currency.
export function inspectCctpxNativeFeePolicy(transfer:ReturnType<typeof decodeCctpxDirectTransfer>){
 const quote=decodeCctpxSignedQuote(transfer.signedQuote);
 if(quote.feeToken.toLowerCase()!==zeroAddress)throw Error('CCTPx quote must use native currency');
 const item=quote.items.find(x=>x.quoteType==='PRE_FINALITY');
 const requested=transfer.minFinalityThreshold<2000;
 if(requested!==Boolean(item))throw Error('Pre-finality quote mismatch');
 if(item){
 const args=[transfer.tokenId.toLowerCase(),transfer.amount.toString(),transfer.destination.toString()];
 const hash=keccak256(encodeAbiParameters(parseAbiParameters('string[]'),[args]));
 if(hash.toLowerCase()!==item.quoteArgsHash.toLowerCase())throw Error('Pre-finality quote arguments mismatch');
 }
 return {preFinalityRequested:requested,nativePreFinalityFee:item?.amount??0n,destinationFeeAuthorized:false as const};
}
