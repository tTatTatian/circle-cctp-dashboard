import {getAddress,toHex,keccak256,type EIP1193Provider,type Hex} from 'viem';
import {eurcSourceRouteEnabled} from './eurcSourceExecution';
import {currentWallet,requireAgreement} from './conventionalCctp';
import {TransferJournal} from './journal';
import {getEurcSourceReservation} from './eurcSourceReservation';
import {simulateImportedEurcRedemption} from './cctpxRedemptionSimulation';
import {destinationReceiptClients} from './cctpxDestinationRpc';
import {observeBaseRedemptionDataFee} from './cctpxBaseFee';
import {withRecoveryLock} from './recoveryLock';
import {withEurcRedemptionReservation} from './cctpxRedemptionReservation';
export const eurcDirectRedemptionEnabled:boolean=true;
const isHash=(x:unknown):x is Hex=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x);
function original(id:string,wallet:string){
 const record=new TransferJournal(localStorage,'mainnet').outstanding().find(r=>r.id===id);
 const saved=JSON.parse(localStorage.getItem('circle-mainnet-intent:'+id)??'null');
 const source=getEurcSourceReservation(localStorage,id,'transfer');
 if(!record||!isHash(record.sourceTx)||record.destinationTx||saved?.adapter!=='eurc-direct-v1'||getAddress(saved.review.wallet)!==getAddress(wallet)||getAddress(saved.review.recipient)!==getAddress(wallet)||!source?.finalizedBlockHash||source.hash!==record.sourceTx.toLowerCase()||![0,6].includes(saved.route.source)||saved.route.destination!==(saved.route.source===6?0:6))throw Error('Verify the original finalized EURC source before redemption');
 return {sourceTx:record.sourceTx.toLowerCase() as Hex,sourceBlock:source.finalizedBlockHash,intent:{wallet:getAddress(wallet),recipient:getAddress(wallet),amount:saved.review.amount,source:saved.route.source as number,destination:saved.route.destination as number}};
}
export async function reviewDirectEurcRedemption(id:string,wallet:string,maxFeeWei?:bigint){
 if(maxFeeWei!==undefined&&maxFeeWei<=0n)throw Error('Enter an explicit positive destination network fee cap');
 const o=original(id,wallet);
 const simulation=await simulateImportedEurcRedemption(o.intent,o.sourceTx);
 if(simulation.sourceBlock!==o.sourceBlock)throw Error('Original source block changed');
 const peers=destinationReceiptClients(o.intent.destination).clients;
 const observations=await Promise.all(peers.map(async c=>{
  const [gas,price,balance,pending,latest]=await Promise.all([c.estimateGas({account:o.intent.wallet,to:simulation.transmitter,data:simulation.calldata,value:0n}),c.getGasPrice(),c.getBalance({address:o.intent.wallet}),c.getTransactionCount({address:o.intent.wallet,blockTag:'pending'}),c.getTransactionCount({address:o.intent.wallet,blockTag:'latest'})]);
  if(gas<=0n||price<=0n||pending!==latest||!Number.isSafeInteger(pending)||pending<0)throw Error('Destination gas or wallet nonce unavailable');
  return {gas,price,balance,pending};
 }));
 const walletNonce=requireAgreement(observations.map(x=>x.pending));
 const cap=(xs:bigint[])=>(xs.reduce((a,b)=>a>b?a:b)*120n+99n)/100n;
 const gas=cap(observations.map(x=>x.gas)),gasPrice=cap(observations.map(x=>x.price));
 const l1FeeWei=o.intent.destination===6?(await observeBaseRedemptionDataFee(peers,{to:simulation.transmitter,data:simulation.calldata,gas,gasPrice,nonce:walletNonce})).l1FeeEstimateWei:0n;
 const estimatedNetworkFeeWei=gas*gasPrice+l1FeeWei;
 const reviewedCap=maxFeeWei??estimatedNetworkFeeWei;
 if(estimatedNetworkFeeWei>reviewedCap||observations.some(x=>x.balance<estimatedNetworkFeeWei))throw Error('Destination fee exceeds cap or available ETH balance');
 return {id,...o,simulation,walletNonce,gas,gasPrice,l1FeeWei,estimatedNetworkFeeWei,maxFeeWei:reviewedCap,createdAt:Date.now(),executionAuthorized:false as const};
}
export type EurcRedemptionReview=Awaited<ReturnType<typeof reviewDirectEurcRedemption>>;
export function buildEurcRedemptionWalletRequest(review:EurcRedemptionReview,fresh:EurcRedemptionReview,baseFeeAck:boolean,now=Date.now()){
 if(now<review.createdAt||now-review.createdAt>120000||!Number.isSafeInteger(now)||review.id!==fresh.id||review.sourceTx!==fresh.sourceTx||review.sourceBlock!==fresh.sourceBlock||review.intent.wallet!==fresh.intent.wallet||review.intent.recipient!==fresh.intent.recipient||review.intent.source!==fresh.intent.source||review.intent.destination!==fresh.intent.destination||review.intent.amount!==fresh.intent.amount||review.simulation.nonce!==fresh.simulation.nonce||review.simulation.transmitter!==fresh.simulation.transmitter||review.simulation.calldata!==fresh.simulation.calldata||review.walletNonce!==fresh.walletNonce||review.maxFeeWei!==fresh.maxFeeWei||review.gas<fresh.gas||review.gasPrice<fresh.gasPrice||review.l1FeeWei<fresh.l1FeeWei||review.estimatedNetworkFeeWei>review.maxFeeWei||fresh.estimatedNetworkFeeWei>review.estimatedNetworkFeeWei)throw Error('Original redemption evidence or fee changed; review again');
 if(review.intent.destination===6&&!baseFeeAck)throw Error('Base future L1 data fee acknowledgement required');
 return {from:review.intent.wallet,to:review.simulation.transmitter,data:review.simulation.calldata,value:'0x0' as const,chainId:toHex(review.intent.destination===6?8453:1),nonce:toHex(review.walletNonce),gas:toHex(review.gas),gasPrice:toHex(review.gasPrice)};
}
export async function submitDirectEurcRedemption(provider:EIP1193Provider,review:EurcRedemptionReview,baseFeeAck:boolean){
 if(!eurcDirectRedemptionEnabled||!eurcSourceRouteEnabled(review.intent.source,review.intent.destination))throw Error('Direct EURC destination redemption release not enabled for this route');
 return withRecoveryLock(async()=>{
  const chain=review.intent.destination===6?8453:1;
  const check=async()=>{if(await currentWallet(provider)!==review.intent.wallet||BigInt(await provider.request({method:'eth_chainId'}))!==BigInt(chain))throw Error('Connect original wallet on the destination network');};
  await check();
  const fresh=await reviewDirectEurcRedemption(review.id,review.intent.wallet,review.maxFeeWei);
  const tx=buildEurcRedemptionWalletRequest(review,fresh,baseFeeAck);
  await check();
  return withEurcRedemptionReservation({wallet:review.intent.wallet,domain:review.intent.destination,nonce:fresh.simulation.nonce,sourceTx:fresh.sourceTx,sourceBlock:fresh.sourceBlock,walletNonce:fresh.walletNonce,callHash:keccak256(tx.data)},async recordHash=>{
   const hash=await provider.request({method:'eth_sendTransaction',params:[tx]});
   if(!isHash(hash))throw Error('No destination wallet hash returned; recover original request');
   recordHash(hash);window.dispatchEvent(new Event('circle-history-refresh'));
   return {destinationCandidate:hash,settlementVerified:false as const};
  });
 });
}
