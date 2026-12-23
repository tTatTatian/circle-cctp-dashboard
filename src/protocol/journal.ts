import {transition,type TransferRecord,type TransferState} from './lifecycle';
export interface JournalStorage {getItem(key:string):string|null;setItem(key:string,value:string):void}
const key='circle-cctp-journal-v1';
const validHash=(hash:unknown):hash is string=>typeof hash==='string'&&(/^0x[0-9a-fA-F]{64}$/.test(hash)||/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(hash));
const states=new Set(['draft','quoted','authorized','submitted','recovery-required','delivered','settled','cancelled']);
export class TransferJournal {
 private readonly key:string;
 constructor(private storage:JournalStorage,environment:'testnet'|'mainnet'='testnet'){if(environment!=='testnet'&&environment!=='mainnet')throw new Error('Invalid journal environment');this.key=environment==='mainnet'?'circle-cctp-mainnet-journal-v1':key;}
 list():TransferRecord[]{
  const raw=this.storage.getItem(this.key);if(raw===null)return [];
  const records:unknown=JSON.parse(raw);
  if(!Array.isArray(records)||records.some(r=>!r||typeof r.id!=='string'||!states.has(r.state)||(r.sourceTx!==undefined&&!validHash(r.sourceTx))||(r.destinationTx!==undefined&&!validHash(r.destinationTx))))throw new Error('Invalid journal; manual recovery required');
  if(new Set(records.map(r=>r.id)).size!==records.length)throw new Error('Duplicate journal identifiers');
  return records.map(r=>({id:r.id,state:r.state,sourceTx:r.sourceTx,destinationTx:r.destinationTx}));
 }
 create(id:string){const records=this.list();if(!id||records.some(r=>r.id===id))throw new Error('Invalid or duplicate transfer ID');const record:TransferRecord={id,state:'draft'};this.storage.setItem(this.key,JSON.stringify([...records,record]));return record;}
 advance(id:string,next:TransferState){const records=this.list();const record=records.find(r=>r.id===id);if(!record)throw new Error('Unknown transfer');if(next==='settled'&&this.key==='circle-cctp-mainnet-journal-v1'){
 const rawIntent=this.storage.getItem('circle-mainnet-intent:'+id);
 if(rawIntent===null)throw new Error('Missing mainnet settlement intent');
 const intent=JSON.parse(rawIntent);
 if(intent?.route?.asset==='EURC'||intent?.route?.protocol==='CCTPX')throw new Error('EURC settlement requires authenticated reconciliation');
 if(intent?.route?.asset!=='USDC'||!['CCTP_V1','CCTP_V2'].includes(intent?.route?.protocol))throw new Error('Unrecognized mainnet settlement intent');
 }
 const updated=transition(record,next);this.storage.setItem(this.key,JSON.stringify(records.map(r=>r.id===id?updated:r)));return updated;}
 recordHash(id:string,side:'sourceTx'|'destinationTx',hash:string){
  if(!validHash(hash))throw new Error('Invalid transaction identifier');
  const records=this.list();const record=records.find(r=>r.id===id);
  if(!record||!['submitted','recovery-required'].includes(record.state))throw new Error('Transfer not submitted');
  if(record[side]&&record[side]!==hash)throw new Error('Conflicting transaction evidence');
  const updated={...record,[side]:hash};this.storage.setItem(this.key,JSON.stringify(records.map(r=>r.id===id?updated:r)));return updated;
 }
 // Authenticated local reconciliation only. Never calls a wallet or broadcasts.
 async settleAuthenticatedEurc(id:string){
  if(this.key!=='circle-cctp-mainnet-journal-v1')throw new Error('Mainnet EURC journal required');
  const {withRecoveryLock}=await import('./recoveryLock');
  const {verifyAuthenticatedEurcSettlement}=await import('./cctpxAuthenticatedSettlement');
  return withRecoveryLock(async()=>{
   const records=this.list(),record=records.find(r=>r.id===id);
   if(!record)throw new Error('Unknown transfer');
   const intentKey='circle-mainnet-intent:'+id,rawIntent=this.storage.getItem(intentKey);
   const sameHash=(a?:string,b?:string)=>Boolean(a&&b&&a.toLowerCase()===b.toLowerCase());
   const conflict=(rows:TransferRecord[])=>rows.some(r=>r.id!==id&&(sameHash(r.sourceTx,record.sourceTx)||sameHash(r.destinationTx,record.destinationTx)));
   if(conflict(records))throw new Error('Duplicate transfer transaction identity');
   const proof=await verifyAuthenticatedEurcSettlement(record,rawIntent);
   const fresh=this.list(),current=fresh.find(r=>r.id===id);
   if(!current||JSON.stringify(current)!==JSON.stringify(record)||this.storage.getItem(intentKey)!==rawIntent||conflict(fresh))throw new Error('Journal or intent changed during verification');
   const updated=transition(current,'settled');
   this.storage.setItem('circle-mainnet-settlement-evidence:'+id,JSON.stringify({version:1,verifiedAt:Date.now(),proof}));
   this.storage.setItem(this.key,JSON.stringify(fresh.map(r=>r.id===id?updated:r)));
   return {record:updated,proof};
  });
 }
 outstanding(){return this.list().filter(r=>['authorized','submitted','recovery-required'].includes(r.state)||(this.key==='circle-cctp-mainnet-journal-v1'&&r.state==='delivered'));}
}
// Local journal is not on-chain evidence or a cross-tab execution lock.
// Never use it alone to authorize a new burn or retry.
