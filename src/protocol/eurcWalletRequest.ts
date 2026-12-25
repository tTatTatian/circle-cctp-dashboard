import {getAddress,toHex,type EIP1193Provider} from 'viem';
import {assertExactEurcPlannedCall} from './eurcDirectPlan';
import {inspectEurcDirectPreflight} from './eurcDirectPreflight';
import {currentWallet} from './conventionalCctp';
export type EurcReview=Awaited<ReturnType<typeof inspectEurcDirectPreflight>>;
export async function assertEurcWalletContext(provider:EIP1193Provider,review:EurcReview){
 const [account,chain]=await Promise.all([currentWallet(provider),provider.request({method:'eth_chainId'})]);
 if(account!==getAddress(review.request.wallet)||BigInt(chain)!==BigInt(review.plan[review.action].chainId))throw Error('Switch wallet to the reviewed account and source network before continuing');
}
export function buildReviewedEurcWalletRequest(review:EurcReview,fresh:EurcReview,maximumProtocolFeeWei:bigint,baseDataFeeAcknowledged:boolean,now=Date.now()){
 const r=review.request,f=fresh.request;
 if(r.source!==f.source||r.destination!==f.destination||r.wallet!==f.wallet||r.recipient!==f.recipient||r.amount!==f.amount||r.speed!==f.speed||(r.delivery??'forward')!==(f.delivery??'forward')||review.action!==fresh.action)throw Error('EURC review or required action changed; review again');
 if(review.quote.signedQuote!==fresh.quote.signedQuote||review.quote.requestedAt!==fresh.quote.requestedAt||review.plan.quoteHash!==fresh.plan.quoteHash||review.plan.quoteExpiryRaw!==fresh.plan.quoteExpiryRaw||review.plan.nativeFeeWei!==fresh.plan.nativeFeeWei||maximumProtocolFeeWei<0n||fresh.plan.nativeFeeWei>maximumProtocolFeeWei)throw Error('Circle quote or protocol fee changed; review again');
 if(!Number.isSafeInteger(now)||now<review.quote.requestedAt||now-review.quote.requestedAt>120000||!review.signature.quoteSignatureVerified||!fresh.signature.quoteSignatureVerified||!fresh.expiry.expiryVerified||!fresh.plan.forwardArgsVerified||!fresh.gas.simulationCorroborated||!fresh.sourceIdentity.identityVerified||!fresh.destinationIdentity.identityVerified)throw Error('EURC security evidence expired or incomplete');
 if(r.speed==='FAST'&&(fresh.fastCapacity===null||fresh.fastCapacity<fresh.plan.amount))throw Error('EURC Fast allowance exhausted; review again');
 if(r.source===6&&!baseDataFeeAcknowledged)throw Error('Base future L1 data fee is not strictly capped; acknowledgement required');
 if(!Number.isSafeInteger(fresh.gas.nonce)||fresh.gas.nonce<0||fresh.gas.nonce!==review.gas.nonce||fresh.gas.gasLimit<=0n||fresh.gas.gasPriceLimit<=0n||fresh.gas.gasLimit>review.gas.gasLimit||fresh.gas.gasPriceLimit>review.gas.gasPriceLimit||fresh.gas.l1EstimateWei>review.gas.l1EstimateWei||fresh.gas.estimatedTotalWei>review.gas.estimatedTotalWei)throw Error('Nonce or network fees changed above reviewed estimate; review again');
 const call=fresh.plan[fresh.action];
 assertExactEurcPlannedCall(review.plan[review.action],call);
 if(!review.wallet.account||!fresh.wallet.account||review.wallet.account.kind!==fresh.wallet.account.kind||review.wallet.account.code!==fresh.wallet.account.code)throw Error('Wallet account type or delegation changed; review again');
 if(fresh.wallet.balance<fresh.plan.amount||fresh.wallet.nativeBalance<review.gas.estimatedTotalWei+(fresh.action==='approval'?fresh.plan.nativeFeeWei:0n)||(fresh.action==='transfer'?fresh.wallet.allowance!==fresh.plan.amount:fresh.wallet.allowance!==0n))throw Error('Wallet balance or exact allowance changed; review again');
 return {from:call.from,to:call.to,data:call.data,value:toHex(call.value),chainId:toHex(call.chainId),nonce:toHex(fresh.gas.nonce),gas:toHex(review.gas.gasLimit),gasPrice:toHex(review.gas.gasPriceLimit)};
}
// Reuse the exact reviewed signed quote; never silently replace it with a newer quote.
export async function confirmEurcWalletRequest(provider:EIP1193Provider,review:EurcReview,feeCap:bigint,baseDataFeeAcknowledged:boolean){
 await assertEurcWalletContext(provider,review);
 const fresh=await inspectEurcDirectPreflight(review.request,feeCap,review.quote);
 const transaction=buildReviewedEurcWalletRequest(review,fresh,feeCap,baseDataFeeAcknowledged);
 await assertEurcWalletContext(provider,review);
 return {fresh,transaction};
}
