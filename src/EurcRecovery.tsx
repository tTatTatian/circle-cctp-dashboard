import {useState} from 'react';
import type {EIP1193Provider} from 'viem';
import {TransferJournal} from './protocol/journal';
import {inspectEurcRecovery} from './protocol/cctpxRecovery';
export function EurcRecovery(){
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 async function inspect(){
 setBusy(true);
 try{
 const journal=new TransferJournal(window.localStorage,'mainnet');
 const records=journal.list().filter(r=>['submitted','recovery-required','delivered'].includes(r.state)).filter(r=>JSON.parse(localStorage.getItem('circle-mainnet-intent:'+r.id)??'null')?.route?.asset==='EURC');
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 const results=[];
 for(const record of records)results.push(await inspectEurcRecovery(record.id,provider));
 setStatus(results.length?JSON.stringify(results,null,2):'No recoverable EURC transfers on this device.');
 }catch(e){setStatus(e instanceof Error?e.message:'Recovery inspection failed');}finally{setBusy(false);}
 }
 return <div><h3>EURC recovery</h3><p>Inspect existing transfers and wallet batches. No new transfer is submitted. Forward retry remains disabled pending trusted on-chain verification.</p><button disabled={busy} onClick={inspect}>{busy?'Inspecting…':'Inspect EURC recovery'}</button>{status&&<pre role="status" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{status}</pre>}</div>;
}
