import {transition,type TransferRecord,type TransferState} from './lifecycle';
export interface JournalStorage {getItem(key:string):string|null;setItem(key:string,value:string):void}
const key='circle-cctp-journal-v1';
const states=new Set(['draft','quoted','authorized','submitted','recovery-required','delivered','settled','cancelled']);
export class TransferJournal {
 constructor(private storage:JournalStorage){}
 list():TransferRecord[]{
  const raw=this.storage.getItem(key);if(raw===null)return [];
  const records:unknown=JSON.parse(raw);
  if(!Array.isArray(records)||records.some(r=>!r||typeof r.id!=='string'||!states.has(r.state)))throw new Error('Invalid journal; manual recovery required');
  if(new Set(records.map(r=>r.id)).size!==records.length)throw new Error('Duplicate journal identifiers');
  return records.map(r=>({id:r.id,state:r.state,sourceTx:r.sourceTx,destinationTx:r.destinationTx}));
 }
 create(id:string){const records=this.list();if(!id||records.some(r=>r.id===id))throw new Error('Invalid or duplicate transfer ID');const record:TransferRecord={id,state:'draft'};this.storage.setItem(key,JSON.stringify([...records,record]));return record;}
 advance(id:string,next:TransferState){const records=this.list();const record=records.find(r=>r.id===id);if(!record)throw new Error('Unknown transfer');const updated=transition(record,next);this.storage.setItem(key,JSON.stringify(records.map(r=>r.id===id?updated:r)));return updated;}
 recordHash(id:string,side:'sourceTx'|'destinationTx',hash:string){
  if(!/^0x[0-9a-fA-F]{64}$/.test(hash)&&! /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(hash))throw new Error('Invalid transaction identifier');
  const records=this.list();const record=records.find(r=>r.id===id);
  if(!record||!['submitted','recovery-required'].includes(record.state))throw new Error('Transfer not submitted');
  if(record[side]&&record[side]!==hash)throw new Error('Conflicting transaction evidence');
  const updated={...record,[side]:hash};this.storage.setItem(key,JSON.stringify(records.map(r=>r.id===id?updated:r)));return updated;
 }
 outstanding(){return this.list().filter(r=>['authorized','submitted','recovery-required'].includes(r.state));}
}
// Local journal is not on-chain evidence or a cross-tab execution lock.
// Never use it alone to authorize a new burn or retry.
