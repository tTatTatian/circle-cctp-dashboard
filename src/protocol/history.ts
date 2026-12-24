import {TransferJournal,type JournalStorage} from './journal';
import {conventionalRecords} from './conventionalCctp';
import type {TransferRecord} from './lifecycle';
export type HistoryRecord=TransferRecord&{environment:'testnet'|'mainnet';asset:'USDC'|'EURC'|'Unknown';protocol?:string;adapter?:'conventional';source?:number;destination?:number;amount?:string;speed?:string;wallet?:string};
export function readUnifiedHistory(storage:JournalStorage){
 const records:HistoryRecord[]=[];const errors:string[]=[];
 for(const environment of ['testnet','mainnet'] as const){
  try{
   for(const record of new TransferJournal(storage,environment).list()){
    let asset:HistoryRecord['asset']=environment==='testnet'?'USDC':'Unknown';
    let protocol:string|undefined;
    if(environment==='mainnet'){try{const route=JSON.parse(storage.getItem('circle-mainnet-intent:'+record.id)??'null')?.route;
     if(route?.asset==='USDC'||route?.asset==='EURC')asset=route.asset;
     if(['CCTP_V1','CCTP_V2','CCTPX'].includes(route?.protocol))protocol=route.protocol;
    }catch{errors.push('Mainnet intent unavailable for '+record.id);}}
    records.push({...record,environment,asset,protocol});
   }
  }catch{errors.push(environment+' journal unavailable; preserve local data for manual recovery.');}
 }
 try{
 for(const r of conventionalRecords(storage)){
 const state:TransferRecord['state']=r.phase==='settled'?'settled':r.phase==='cancelled'?'cancelled':r.pending?'recovery-required':r.sourceHash?'submitted':'authorized';
 records.push({id:r.id,state,environment:'mainnet',asset:'USDC',protocol:'CCTP_V2',adapter:'conventional',source:r.source,destination:r.destination,amount:r.amount,speed:r.speed,wallet:r.wallet,sourceTx:r.sourceHash,destinationTx:r.mintHash});
 }
 }catch{errors.push('Conventional journal unavailable; preserve local data.');}
 return {records,errors};
}
