import {TransferJournal,type JournalStorage} from './journal';
import {conventionalRecords} from './conventionalCctp';
import type {TransferRecord} from './lifecycle';
export type HistoryRecord=TransferRecord&{environment:'testnet'|'mainnet';asset:'USDC'|'EURC'|'Unknown';protocol?:string;adapter?:'conventional'|'eurc-evidence';source?:number;destination?:number;amount?:string;speed?:string;wallet?:string;importedSettlementEvidence?:boolean};
export function readUnifiedHistory(storage:JournalStorage){
 const records:HistoryRecord[]=[];const errors:string[]=[];
 for(const environment of ['testnet','mainnet'] as const){
  try{
   for(const record of new TransferJournal(storage,environment).list()){
    let asset:HistoryRecord['asset']=environment==='testnet'?'USDC':'Unknown';
    let protocol:string|undefined;
    let metadata:Partial<Pick<HistoryRecord,'wallet'|'source'|'destination'|'amount'|'speed'>>={};
    if(environment==='mainnet'){try{const saved=JSON.parse(storage.getItem('circle-mainnet-intent:'+record.id)??'null');const route=saved?.route;const review=saved?.review;
     if(typeof review?.wallet==='string'&&/^0x[0-9a-f]{40}$/i.test(review.wallet)&&Number.isInteger(route?.source)&&Number.isInteger(route?.destination)&&review.source===route.source&&review.destination===route.destination){metadata={wallet:review.wallet,source:route.source,destination:route.destination,amount:typeof review.amount==='string'?review.amount:undefined,speed:typeof route.speed==='string'?route.speed:undefined};}
     if(route?.asset==='USDC'||route?.asset==='EURC')asset=route.asset;
     if(['CCTP_V1','CCTP_V2','CCTPX'].includes(route?.protocol))protocol=route.protocol;
    }catch{errors.push('Mainnet intent unavailable for '+record.id);}}
    records.push({...record,environment,asset,protocol,...metadata});
   }
  }catch{errors.push(environment+' journal unavailable; preserve local data for manual recovery.');}
 }
 try{
 for(const r of conventionalRecords(storage)){
 const state:TransferRecord['state']=r.phase==='settled'?'settled':r.phase==='cancelled'?'cancelled':r.pending?'recovery-required':r.sourceHash?'submitted':'authorized';
 records.push({id:r.id,state,environment:'mainnet',asset:'USDC',protocol:'CCTP_V2',adapter:'conventional',source:r.source,destination:r.destination,amount:r.amount,speed:r.speed,wallet:r.wallet,sourceTx:r.sourceHash,destinationTx:r.mintHash});
 }
 }catch{errors.push('Conventional journal unavailable; preserve local data.');}
 // Imported evidence is display-only; never manufacture an executable journal.
 const indexed=storage as JournalStorage & {length?:number;key?:(index:number)=>string|null};
 try{
 for(let i=0;i<(indexed.length??0);i++){
 const key=indexed.key?.(i);
 if(!key?.startsWith('circle-eurc-verified-source-v1:'))continue;
 let e;try{e=JSON.parse(storage.getItem(key)??'null');}catch{errors.push('Malformed EURC evidence entry');continue;}const v=e?.intent;
 const hash=(x:unknown)=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x);
 if(e?.version!==1||e.recoveryAuthorized!==false||!hash(e.sourceTx)||!hash(e.blockHash)||!hash(e.messageHash)||!hash(e.sourceCallHash)||!v||!/^0x[0-9a-f]{40}$/i.test(v.wallet)||v.wallet.toLowerCase()!==v.recipient?.toLowerCase()||![0,6].includes(v.source)||v.destination!==(v.source===6?0:6)||typeof v.amount!=='string'||!/^\d+(\.\d{1,6})?$/.test(v.amount)||!['FAST','SLOW'].includes(e.speed)||key!=='circle-eurc-verified-source-v1:'+v.wallet.toLowerCase()+':'+v.source+':'+e.sourceTx.toLowerCase())continue;
 if(records.some(r=>r.environment==='mainnet'&&r.sourceTx?.toLowerCase()===e.sourceTx.toLowerCase()))continue;
 records.push({id:key,state:'recovery-required',environment:'mainnet',asset:'EURC',protocol:'CCTPX',adapter:'eurc-evidence',source:v.source,destination:v.destination,amount:v.amount,speed:e.speed,wallet:v.wallet,sourceTx:e.sourceTx,destinationTx:hash(e.destinationTx)?e.destinationTx:undefined,importedSettlementEvidence:!!(hash(e.destinationTx)&&e.settlementEvidence?.sourceTx===e.sourceTx.toLowerCase()&&e.settlementEvidence?.destinationTx===e.destinationTx.toLowerCase()&&e.settlementEvidence?.retryAuthorized===false&&hash(e.settlementEvidence?.source?.proofHash)&&hash(e.settlementEvidence?.destination?.proofHash)&&Number.isSafeInteger(e.settlementVerifiedAt))});
 }
 }catch{errors.push('Imported EURC evidence unavailable; preserve local data.');}
 // Reservations are submission hints only, not proof of delivery.
 for(let i=0;i<(indexed.length??0);i++){
 const key=indexed.key?.(i);if(!key?.startsWith('circle-eurc-redemption-v1:'))continue;
 try{
 const e=JSON.parse(storage.getItem(key)??'null');
 const hash=(x:unknown)=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x);
 if(e?.version!==1||!hash(e.sourceTx)||!hash(e.nonce)||![0,6].includes(e.domain)||!/^0x[0-9a-f]{40}$/i.test(e.wallet)||key!=='circle-eurc-redemption-v1:'+e.domain+':'+e.nonce.toLowerCase())continue;
 const row=records.find(r=>r.asset==='EURC'&&r.environment==='mainnet'&&r.sourceTx?.toLowerCase()===e.sourceTx.toLowerCase()&&r.wallet?.toLowerCase()===e.wallet.toLowerCase()&&r.destination===e.domain);
 if(row){if(!row.destinationTx&&hash(e.destinationTx))row.destinationTx=e.destinationTx;continue;}
 if(records.some(r=>r.environment==='mainnet'&&r.sourceTx?.toLowerCase()===e.sourceTx.toLowerCase()))continue;
 records.push({id:key,state:'recovery-required',environment:'mainnet',asset:'EURC',protocol:'CCTPX',adapter:'eurc-evidence',source:e.domain===0?6:0,destination:e.domain,wallet:e.wallet,sourceTx:e.sourceTx,destinationTx:hash(e.destinationTx)?e.destinationTx:undefined});
 }catch{errors.push('Malformed EURC redemption reservation');}
 }
 return {records,errors};
}
