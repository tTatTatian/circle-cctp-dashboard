import {getAddress,type EIP1193Provider,type Hex} from 'viem';
import {TransferJournal,type JournalStorage} from './journal';
import {withRecoveryLock} from './recoveryLock';
import {conventionalRecords,currentWallet} from './conventionalCctp';
import {confirmEurcWalletRequest,assertEurcWalletContext,type EurcReview} from './eurcWalletRequest';
import {archiveRejectedEurcSourceAction,getEurcSourceReservation,reserveEurcSourceAction,recordEurcSourceActionHash,verifyReservedEurcSourceAction,type EurcSourceAction} from './eurcSourceReservation';
import {validateStablecoinAmount} from './bridgeKit';
// Release remains separate from implementation. Enable only after review, CI and recovery gate.
export const eurcSourceExecutionEnabled:boolean=true;
// Route-specific release evidence. Base→Ethereum: Actions 51795924646 attempt 2.
// Ethereum→Base: Actions 51829153068, two independent peers on both chains,
// finalized exact direct source and destination token movement, historical attestation,
// and signed Standard/Fast automatic/manual quotes. This is not a new wallet transfer.
export const eurcCanaryRoutes:readonly string[]=['6:0','0:6'];
export function eurcSourceRouteEnabled(source:number,destination:number){return eurcSourceExecutionEnabled&&eurcCanaryRoutes.includes(source+':'+destination);}
// Signed manual quote and verified optional forwarding source: Actions 51800224590.
export const eurcManualExecutionEnabled:boolean=true;
const isHash=(x:unknown):x is Hex=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x);
const intentKey=(id:string)=>'circle-mainnet-intent:'+id;
type Saved={adapter:'eurc-direct-v1';route:{asset:'EURC';protocol:'CCTPX';source:number;destination:number;speed:'FAST'|'SLOW';delivery?:'forward'|'manual'};review:{wallet:string;recipient:string;amount:string;source:number;destination:number};};
function savedIntent(review:EurcReview):Saved{
 const {wallet,recipient,amount,source,destination,speed,delivery}=review.request;
 return {adapter:'eurc-direct-v1',route:{asset:'EURC',protocol:'CCTPX',source,destination,speed,delivery:delivery??'forward'},review:{wallet:getAddress(wallet),recipient:getAddress(recipient),amount,source,destination}};
}
function readIntent(storage:JournalStorage,id:string):Saved{
 const raw=storage.getItem(intentKey(id));const row=JSON.parse(raw??'null');
 if(row?.adapter!=='eurc-direct-v1'||row.route?.asset!=='EURC'||row.route.protocol!=='CCTPX'||![0,6].includes(row.route.source)||row.route.destination!==(row.route.source===0?6:0)||!['FAST','SLOW'].includes(row.route.speed)||row.route.delivery!==undefined&&!['forward','manual'].includes(row.route.delivery)||row.review?.source!==row.route.source||row.review.destination!==row.route.destination||getAddress(row.review.wallet)!==getAddress(row.review.recipient)||validateStablecoinAmount(row.review.amount)<=0n)throw Error('Malformed direct EURC intent; reconcile original request');
 return row as Saved;
}
function exactIntent(a:Saved,b:Saved){
 return a.route.source===b.route.source&&a.route.destination===b.route.destination&&a.route.speed===b.route.speed&&(a.route.delivery??'forward')===(b.route.delivery??'forward')&&getAddress(a.review.wallet)===getAddress(b.review.wallet)&&getAddress(a.review.recipient)===getAddress(b.review.recipient)&&validateStablecoinAmount(a.review.amount)===validateStablecoinAmount(b.review.amount);
}
export function directEurcPending(storage:JournalStorage,wallet:string){
 const journal=new TransferJournal(storage,'mainnet');
 return journal.outstanding().flatMap(record=>{
  const saved=JSON.parse(storage.getItem(intentKey(record.id))??'null');
  if(saved?.adapter!=='eurc-direct-v1')return [];
  const intent=readIntent(storage,record.id);
  if(getAddress(intent.review.wallet)!==getAddress(wallet))return [];
  return [{record,intent,approval:getEurcSourceReservation(storage,record.id,'approval'),transfer:getEurcSourceReservation(storage,record.id,'transfer')}];
 });
}
export function requireEurcSourceSlot(storage:JournalStorage,review:EurcReview){
 if(conventionalRecords(storage).some(r=>!['settled','cancelled'].includes(r.phase)))throw Error('Resolve existing USDC transfer before a new EURC source request');
 const journal=new TransferJournal(storage,'mainnet'),pending=journal.outstanding();
 if(!pending.length)return undefined;
 if(pending.length!==1)throw Error('Resolve existing mainnet transfers first');
 const record=pending[0],id=record.id;
 const saved=readIntent(storage,id);
 if(!exactIntent(saved,savedIntent(review))||record.sourceTx||record.destinationTx||getEurcSourceReservation(storage,id,'transfer'))throw Error('Resolve existing original EURC transfer first; never repeat a transfer');
 const approved=getEurcSourceReservation(storage,id,'approval');
 if(!approved?.finalizedBlockHash||!approved.hash||review.action!=='transfer')throw Error('Verify original finalized approval before reviewing the transfer');
 return id;
}
function persistNew(storage:JournalStorage,review:EurcReview,id:string){
 const journal=new TransferJournal(storage,'mainnet'),value=JSON.stringify(savedIntent(review));
 storage.setItem(intentKey(id),value);
 if(storage.getItem(intentKey(id))!==value)throw Error('EURC intent persistence failed');
 journal.create(id);journal.advance(id,'quoted');journal.advance(id,'authorized');journal.advance(id,'submitted');
 if(journal.list().find(r=>r.id===id)?.state!=='submitted')throw Error('EURC journal persistence failed');
}
export async function submitReviewedEurcSource(provider:EIP1193Provider,review:EurcReview,feeCap:bigint,baseDataFeeAcknowledged:boolean){
 if(review.request.delivery==='manual'&&!eurcManualExecutionEnabled)throw Error('Manual EURC delivery is not yet released for signing');
 if(!eurcSourceRouteEnabled(review.request.source,review.request.destination))throw Error('EURC source execution release not enabled for this route');
 validateStablecoinAmount(review.request.amount);
 return withRecoveryLock(async()=>{
  const storage=window.localStorage,journal=new TransferJournal(storage,'mainnet');
  const existing=requireEurcSourceSlot(storage,review);
  const {fresh,transaction}=await confirmEurcWalletRequest(provider,review,feeCap,baseDataFeeAcknowledged);
  if(requireEurcSourceSlot(storage,fresh)!==existing)throw Error('EURC pending state changed during review');
  await assertEurcWalletContext(provider,fresh);
  if(Date.now()-fresh.quote.requestedAt>120000)throw Error('EURC quote expired; review again');
  const id=existing??crypto.randomUUID();
  if(!existing)persistNew(storage,fresh,id);
  reserveEurcSourceAction(storage,id,fresh.action,fresh.plan,fresh.gas.nonce);
  // All errors after reservation preserve the original request. Never retry a
  // submitted or potentially submitted transfer simply because a wallet timed out.
  try{
   const hash=await provider.request({method:'eth_sendTransaction',params:[transaction]});
   if(!isHash(hash))throw Error('Wallet did not return a transaction hash; recover original wallet request');
   recordEurcSourceActionHash(storage,id,fresh.action,hash);
   if(fresh.action==='transfer')journal.recordHash(id,'sourceTx',hash);
   return {id,action:fresh.action,hash};
  }catch(e){
   // Explicit EIP-1193 rejection is different from an unknown broadcast outcome.
   if(e&&typeof e==='object'&&'code' in e&&e.code===4001&&!getEurcSourceReservation(storage,id,fresh.action)?.hash){
    await archiveRejectedEurcSourceAction(storage,id,fresh.action);
    if(!getEurcSourceReservation(storage,id,'approval'))journal.advance(id,'cancelled');
    throw Error('Wallet rejected the request; no new transaction authorized. Review again if desired.');
   }
   throw e;
  }finally{
   const row=journal.list().find(r=>r.id===id);
   if(row?.state==='submitted')journal.advance(id,'recovery-required');
   window.dispatchEvent(new Event('circle-history-refresh'));
  }
 });
}
export async function reconcileEurcSourceReservation(provider:EIP1193Provider,id:string,action:EurcSourceAction,providedHash?:string){
 return withRecoveryLock(async()=>{
  const storage=window.localStorage,journal=new TransferJournal(storage,'mainnet');
  const record=journal.outstanding().find(r=>r.id===id),saved=readIntent(storage,id);
  if(!record||record.destinationTx||getAddress(await currentWallet(provider))!==getAddress(saved.review.wallet))throw Error('Connect the original EURC wallet');
  const reserved=getEurcSourceReservation(storage,id,action);
  const hash=providedHash?.trim()||reserved?.hash;
  if(!reserved||!isHash(hash)||reserved.call.from!==getAddress(saved.review.wallet)||reserved.call.chainId!==(saved.route.source===6?8453:1))throw Error('Original reserved action and wallet transaction hash required');
  if(action==='transfer'&&record.sourceTx&&record.sourceTx.toLowerCase()!==hash.toLowerCase())throw Error('Conflicting original transfer hash');
  const verified=await verifyReservedEurcSourceAction(storage,id,action,hash);
  if(getAddress(await currentWallet(provider))!==getAddress(saved.review.wallet))throw Error('Wallet changed during recovery');
  if(action==='transfer')journal.recordHash(id,'sourceTx',hash.toLowerCase());
  if(record.state==='submitted')journal.advance(id,'recovery-required');
  window.dispatchEvent(new Event('circle-history-refresh'));
  return verified;
 });
}
// Never sign automatically from a scanner or recovery task.
