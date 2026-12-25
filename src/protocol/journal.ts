import {transition,type TransferRecord,type TransferState,type RevertedTransactionEvidence,type RevertedMintEvidence} from './lifecycle';
export interface JournalStorage {getItem(key:string):string|null;setItem(key:string,value:string):void}
const key='circle-cctp-journal-v1';
const validHash=(hash:unknown):hash is string=>typeof hash==='string'&&(/^0x[0-9a-fA-F]{64}$/.test(hash)||/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(hash));
const states=new Set(['draft','quoted','authorized','submitted','recovery-required','delivered','settled','cancelled','failed']);
const evmHash=(v:unknown):v is string=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const validRevert=(v:unknown):v is RevertedTransactionEvidence=>{const r=v as RevertedTransactionEvidence;return !!r&&evmHash(r.hash)&&evmHash(r.blockHash)&&typeof r.blockNumber==='string'&&/^\d{1,12}$/.test(r.blockNumber);};
const sameHash=(a?:string,b?:string)=>Boolean(a&&b&&a.toLowerCase()===b.toLowerCase());
export class TransferJournal {
 private readonly key:string;
 constructor(private storage:JournalStorage,environment:'testnet'|'mainnet'='testnet'){if(environment!=='testnet'&&environment!=='mainnet')throw new Error('Invalid journal environment');this.key=environment==='mainnet'?'circle-cctp-mainnet-journal-v1':key;}
 list():TransferRecord[]{
  const raw=this.storage.getItem(this.key);if(raw===null)return [];
  const records:unknown=JSON.parse(raw);
  if(!Array.isArray(records)||records.some(r=>!r||typeof r.id!=='string'||!states.has(r.state)||(r.sourceTx!==undefined&&!validHash(r.sourceTx))||(r.destinationTx!==undefined&&!validHash(r.destinationTx))))throw new Error('Invalid journal; manual recovery required');
  if(records.some(r=>r.state==='failed'&&((this.key!==key&&(JSON.parse(this.storage.getItem('circle-mainnet-intent:'+r.id)??'null')?.adapter!=='eurc-direct-v1'||JSON.stringify(JSON.parse(this.storage.getItem('circle-eurc-source-revert-v1:'+r.id+':transfer')??'null')?.proof)!==JSON.stringify(r.sourceRevert)))||!validRevert(r.sourceRevert)||!sameHash(r.sourceRevert.hash,r.sourceTx)||r.destinationTx)||r.state!=='failed'&&r.sourceRevert!==undefined||r.revertedMints!==undefined&&(this.key!==key||!Array.isArray(r.revertedMints)||r.revertedMints.some((e:RevertedMintEvidence)=>!validRevert(e)||!evmHash(e.nonce)||typeof e.attempt!=='string'||!e.attempt||e.hash.toLowerCase()===r.destinationTx?.toLowerCase())||new Set(r.revertedMints.map((e:any)=>e.hash.toLowerCase())).size!==r.revertedMints.length)))throw Error('Invalid reverted transaction journal evidence');
  if(new Set(records.map(r=>r.id)).size!==records.length)throw new Error('Duplicate journal identifiers');
  return records.map(r=>({id:r.id,state:r.state,sourceTx:r.sourceTx,destinationTx:r.destinationTx,...(r.sourceRevert?{sourceRevert:r.sourceRevert}:{}),...(r.revertedMints?{revertedMints:r.revertedMints}:{})}));
 }
 create(id:string){const records=this.list();if(!id||records.some(r=>r.id===id))throw new Error('Invalid or duplicate transfer ID');const record:TransferRecord={id,state:'draft'};this.storage.setItem(this.key,JSON.stringify([...records,record]));return record;}
 advance(id:string,next:TransferState){const records=this.list();const record=records.find(r=>r.id===id);if(!record)throw new Error('Unknown transfer');if(next==='settled'&&this.key==='circle-cctp-mainnet-journal-v1'){
 throw new Error('Mainnet settlement requires authenticated reconciliation');
 }
 const updated=transition(record,next);this.storage.setItem(this.key,JSON.stringify(records.map(r=>r.id===id?updated:r)));return updated;}
 recordHash(id:string,side:'sourceTx'|'destinationTx',hash:string){
  if(!validHash(hash))throw new Error('Invalid transaction identifier');
  const records=this.list();const record=records.find(r=>r.id===id);
  if(!record||!['submitted','recovery-required'].includes(record.state))throw new Error('Transfer not submitted');
  const same=(a?:string,b?:string)=>Boolean(a&&b&&(/^0x[0-9a-f]{64}$/i.test(a)&&/^0x[0-9a-f]{64}$/i.test(b)?a.toLowerCase()===b.toLowerCase():a===b));
  if(record[side]&&!same(record[side],hash))throw new Error('Conflicting transaction evidence');
  if(side==='destinationTx'&&records.some(r=>r.revertedMints?.some(e=>same(e.hash,hash))))throw Error('Previously reverted destination transaction');
  if(records.some(r=>r.id!==id&&same(r[side],hash)))throw new Error('Transaction already belongs to another '+(this.key==='circle-cctp-mainnet-journal-v1'?'mainnet':'testnet')+' record');
  if(record[side])return record;
  const updated={...record,[side]:hash};this.storage.setItem(this.key,JSON.stringify(records.map(r=>r.id===id?updated:r)));return updated;
 }
 // Authenticated local reconciliation only. Never calls a wallet or broadcasts.
 async settleAuthenticatedEurc(id:string,destinationCandidate?:string,archive?:import('./cctpxDestinationRpc').EurcArchiveSession){
  if(this.key!=='circle-cctp-mainnet-journal-v1')throw new Error('Mainnet EURC journal required');
  const {withRecoveryLock}=await import('./recoveryLock');
  const {verifyAuthenticatedEurcSettlement}=await import('./cctpxAuthenticatedSettlement');
  return withRecoveryLock(async()=>{
   const records=this.list(),record=records.find(r=>r.id===id);
   if(!record)throw new Error('Unknown transfer');
   if(destinationCandidate!==undefined&&(!evmHash(destinationCandidate)||record.destinationTx&&!sameHash(record.destinationTx,destinationCandidate)))throw Error('Invalid or conflicting destination candidate');
   const candidate=destinationCandidate?{...record,destinationTx:destinationCandidate.toLowerCase()}:record;
   const intentKey='circle-mainnet-intent:'+id,rawIntent=this.storage.getItem(intentKey);
   const conflict=(rows:TransferRecord[])=>rows.some(r=>r.id!==id&&(sameHash(r.sourceTx,record.sourceTx)||sameHash(r.destinationTx,candidate.destinationTx)));
   if(conflict(records))throw new Error('Duplicate transfer transaction identity');
   const proof=await verifyAuthenticatedEurcSettlement(candidate,rawIntent,archive);
   const fresh=this.list(),current=fresh.find(r=>r.id===id);
   if(!current||JSON.stringify(current)!==JSON.stringify(record)||this.storage.getItem(intentKey)!==rawIntent||conflict(fresh))throw new Error('Journal or intent changed during verification');
   const updated=transition({...current,destinationTx:candidate.destinationTx},'settled');
   this.storage.setItem('circle-mainnet-settlement-evidence:'+id,JSON.stringify({version:1,verifiedAt:Date.now(),proof}));
   this.storage.setItem(this.key,JSON.stringify(fresh.map(r=>r.id===id?updated:r)));
   return {record:updated,proof};
  });
 }
 // Only a finalized reverted reserved EURC transaction can release a failed source action.
 async reconcileFinalizedEurcSourceRevert(id:string,action:'approval'|'transfer',hash:string,wallet:string){
  if(this.key!=='circle-cctp-mainnet-journal-v1'||!evmHash(hash)||!['approval','transfer'].includes(action))throw Error('Invalid EURC revert recovery request');
  const {withRecoveryLock}=await import('./recoveryLock');
  const {getEurcSourceReservation,verifyReservedEurcSourceRevert}=await import('./eurcSourceReservation');
  return withRecoveryLock(async()=>{
   const records=this.list(),record=records.find(r=>r.id===id),intentKey='circle-mainnet-intent:'+id,rawIntent=this.storage.getItem(intentKey);
   const intent=JSON.parse(rawIntent??'null');
   if(!record||!['submitted','recovery-required'].includes(record.state)||record.destinationTx||intent?.adapter!=='eurc-direct-v1'||intent?.review?.wallet?.toLowerCase()!==wallet.toLowerCase()||action==='approval'&&(record.sourceTx||getEurcSourceReservation(this.storage,id,'transfer'))||action==='transfer'&&record.sourceTx&&!sameHash(record.sourceTx,hash))throw Error('Original unresolved EURC source required');
   const reserved=JSON.stringify(getEurcSourceReservation(this.storage,id,action));
   const proof=await verifyReservedEurcSourceRevert(this.storage,id,action,hash as import('viem').Hex);
   const fresh=this.list(),current=fresh.find(r=>r.id===id);
   if(!current||JSON.stringify(current)!==JSON.stringify(record)||this.storage.getItem(intentKey)!==rawIntent||JSON.stringify(getEurcSourceReservation(this.storage,id,action))!==reserved||fresh.some(r=>r.id!==id&&(sameHash(r.sourceTx,hash)||sameHash(r.destinationTx,hash))))throw Error('Original EURC journal or reservation changed');
   const updated:TransferRecord=action==='approval'?transition(current,'cancelled'):{...current,state:'failed',sourceTx:hash.toLowerCase(),sourceRevert:proof};
   const evidenceKey='circle-eurc-source-revert-v1:'+id+':'+action;
   const evidence=JSON.stringify({version:1,proof,verifiedAt:Date.now()});
   this.storage.setItem(evidenceKey,evidence);
   if(this.storage.getItem(evidenceKey)!==evidence)throw Error('EURC revert evidence persistence failed');
   this.storage.setItem(this.key,JSON.stringify(fresh.map(r=>r.id===id?updated:r)));
   return updated;
  });
 }
 // Only recorded wallet hashes can unlock a reverted transfer. Never infer a
 // failed send from a guessed nonce, absent logs or a missing receipt.
 async reconcileFinalizedTestnetRevert(id:string,side:'sourceTx'|'destinationTx'){
  if(this.key!==key)throw Error('Testnet journal required');
  const {withRecoveryLock}=await import('./recoveryLock');
  const {verifyRevertedTestnetSource,verifyRevertedTestnetMint}=await import('./testnetRevertProof');
  return withRecoveryLock(async()=>{
   const before=this.list(),record=before.find(r=>r.id===id);
   if(!record||!['submitted','recovery-required'].includes(record.state)||!record[side])throw Error('Recorded unresolved transaction required');
   const conflict=(rows:TransferRecord[])=>rows.some(r=>r.id!==id&&(sameHash(r.sourceTx,record.sourceTx)||sameHash(r.destinationTx,record.destinationTx)||r.revertedMints?.some(e=>sameHash(e.hash,record.destinationTx))));
   if(conflict(before))throw Error('Duplicate transaction identity');
   const keys=['circle-testnet-intent:'+id,'circle-testnet-burn-reservation:'+id,'circle-testnet-mint-attempt:'+id];
   const snapshots=keys.map(k=>this.storage.getItem(k));
   const mint=side==='destinationTx'?JSON.parse(snapshots[2]??'null'):null;
   if(side==='destinationTx'&&(!mint||mint.state!=='reserved'||!evmHash(mint.nonce)||typeof mint.attempt!=='string'||!mint.attempt))throw Error('Original mint reservation required');
   if(side==='sourceTx'&&(record.destinationTx||snapshots[2]!==null||record.revertedMints?.length))throw Error('Destination attempt exists; source cannot be released');
   const proof=side==='sourceTx'?await verifyRevertedTestnetSource(this.storage,record):await verifyRevertedTestnetMint(this.storage,record);
   const fresh=this.list(),current=fresh.find(r=>r.id===id);
   if(JSON.stringify(current)!==JSON.stringify(record)||keys.some((k,i)=>this.storage.getItem(k)!==snapshots[i])||conflict(fresh))throw Error('Record or reservation changed during verification');
   let updated:TransferRecord;
   if(side==='sourceTx')updated={...record,state:'failed',sourceRevert:proof};
   else {
    if(!('nonce' in proof)||!sameHash(mint.nonce,proof.nonce as string))throw Error('Mint reservation nonce mismatch');
    // Archive and clear in ONE journal write. The original reservation remains
    // locked unless this exact attempt and nonce appear in the archive.
    updated={...record,state:'recovery-required',destinationTx:undefined,revertedMints:[...(record.revertedMints??[]),{...proof,nonce:proof.nonce as string,attempt:mint.attempt}]};
   }
   this.storage.setItem(this.key,JSON.stringify(fresh.map(r=>r.id===id?updated:r)));
   return updated;
  });
 }
 outstanding(){return this.list().filter(r=>['authorized','submitted','recovery-required'].includes(r.state)||(this.key==='circle-cctp-mainnet-journal-v1'&&r.state==='delivered'));}
}
// Local journal is not on-chain evidence or a cross-tab execution lock.
// Never use it alone to authorize a new burn or retry.
