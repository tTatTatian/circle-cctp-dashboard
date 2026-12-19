import {useState,useEffect,useRef,useCallback} from 'react';
import type {EIP1193Provider} from 'viem';
import {TransferJournal} from './protocol/journal';
import {inspectEurcRecovery} from './protocol/cctpxRecovery';
import {inspectJournalEurcEvidence} from './protocol/cctpxRecoveryEvidence';
export function EurcRecovery(){
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const running=useRef(false);
 const inspect=useCallback(async()=>{
 if(running.current)return;
 running.current=true;
 setBusy(true);
 try{
 const journal=new TransferJournal(window.localStorage,'mainnet');
 const records=journal.list().filter(r=>['submitted','recovery-required','delivered'].includes(r.state)).filter(r=>JSON.parse(localStorage.getItem('circle-mainnet-intent:'+r.id)??'null')?.route?.asset==='EURC');
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 const results=[];
 for(const record of records){
 try{
 const inspection=await inspectEurcRecovery(record.id,provider);
 let evidence:unknown=null;
 if(provider&&record.sourceTx){
 try{evidence=await inspectJournalEurcEvidence(record.id,provider);}
 catch(e){evidence={status:'inspection-required',reason:e instanceof Error?e.message:String(e)};}
 }
 results.push({inspection,evidence});
 }catch(e){results.push({id:record.id,status:'inspection-required',reason:e instanceof Error?e.message:String(e)});}
 }
 setStatus(results.length?JSON.stringify(results,null,2):'No recoverable EURC transfers on this device.');
 }catch(e){setStatus(e instanceof Error?e.message:'Recovery inspection failed');}finally{running.current=false;setBusy(false);}
 },[]);
 useEffect(()=>{void inspect();const refresh=()=>{if(document.visibilityState==='visible')void inspect();};const timer=window.setInterval(refresh,30000);window.addEventListener('focus',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);};},[inspect]);
 return <div><h3>EURC recovery</h3><p>Automatically inspect existing transfers and wallet batches while the dashboard is visible. No new transfer is submitted. Forward retry remains disabled pending trusted on-chain verification.</p><button disabled={busy} onClick={inspect}>{busy?'Inspecting…':'Inspect EURC recovery'}</button>{status&&<pre role="status" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{status}</pre>}</div>;
}
