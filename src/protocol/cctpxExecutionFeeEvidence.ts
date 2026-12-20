import type {Hex} from 'viem';
import {decodeCctpxMessageBody} from './cctpxMessage';
import {inspectCctpxMessageIdentity} from './cctpxMessageIdentity';
// Bounds only; the actual CCTPx fee denomination and expiration semantics
// must be authenticated before using these fields to compute token delivery.
export function inspectCctpxExecutionFeeEvidence(source:Hex,attested:Hex){
 inspectCctpxMessageIdentity(source,attested);
 const original=decodeCctpxMessageBody(('0x'+source.slice(298)) as Hex);
 const executed=decodeCctpxMessageBody(('0x'+attested.slice(298)) as Hex);
 if(original.amount<=0n||executed.amount<=0n)throw new Error('Invalid EURC amount');
 return {amount:executed.amount,sourceFee:original.feeExecuted,executedFee:executed.feeExecuted,sourceExpiration:original.expirationBlock,executedExpiration:executed.expirationBlock,feeChanged:original.feeExecuted!==executed.feeExecuted,expirationChanged:original.expirationBlock!==executed.expirationBlock,feePolicyVerified:false as const,expirationPolicyVerified:false as const,settlementVerified:false as const,retryAuthorized:false as const};
}
