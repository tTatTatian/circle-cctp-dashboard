import {useState,useEffect,useRef,useCallback} from 'react';
import type {EIP1193Provider} from 'viem';
import {TransferJournal} from './protocol/journal';
import {inspectEurcRecovery} from './protocol/cctpxRecovery';
import {inspectJournalEurcEvidence} from './protocol/cctpxRecoveryEvidence';
export function EurcRecovery(){
 const [status,setStatus]=useState('');
 const [results,setResults]=useState<{id:string;state:string;sourceTx?:string;destinationTx?:string;candidate?:boolean;authenticated?:boolean;settlementCandidate?:boolean;checks?:{label:string;matched:boolean}[];detail:unknown}[]>([]);
 const [busy,setBusy]=useState(false);
 const running=useRef(false);
 const queued=useRef(false);
 const inspect=useCallback(async()=>{
 if(running.current){queued.current=true;return;}
 running.current=true;
 setBusy(true);
 try{
 const journal=new TransferJournal(window.localStorage,'mainnet');
 const records=journal.list().filter(r=>['submitted','recovery-required','delivered'].includes(r.state)).filter(r=>{try{return JSON.parse(localStorage.getItem('circle-mainnet-intent:'+r.id)??'null')?.route?.asset==='EURC';}catch{return false;}});
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 const results:{id:string;state:string;sourceTx?:string;destinationTx?:string;candidate?:boolean;authenticated?:boolean;settlementCandidate?:boolean;checks?:{label:string;matched:boolean}[];detail:unknown}[]=[];
 for(const record of records){
 try{
 const inspection=await inspectEurcRecovery(record.id,provider);
 let evidence:unknown=null;
 let candidate=false;
 let authenticated=false;
 let settlementCandidate=false;
 let checks:{label:string;matched:boolean}[]=[];
 if(provider&&(record.sourceTx||inspection.recoveredSourceTx)){
 try{const observed=await inspectJournalEurcEvidence(record.id,provider);evidence=observed;candidate=observed.consolidatedCandidate;authenticated=observed.authenticatedCandidate;settlementCandidate=observed.settlementPolicy.candidate;checks=[{label:'Source intent',matched:observed.intentMatched},{label:'Token registry',matched:observed.registryMatched},{label:'Destination message candidate',matched:observed.destinationMessage.status==='candidate'},{label:'Historical attestation candidate',matched:observed.historicalAttestation.status==='candidate'},{label:'Finalized token delivery candidate',matched:observed.tokenDelivery.status==='candidate'},{label:'Authenticated historical evidence candidate',matched:authenticated},{label:'Journal-bound settlement candidate',matched:settlementCandidate},{label:'Settlement authorized',matched:observed.settlementPolicy.settlementAuthorized}];}
 catch(e){evidence={status:'inspection-required',reason:e instanceof Error?e.message:String(e)};}
 }
 results.push({id:record.id,state:record.state,sourceTx:record.sourceTx??inspection.recoveredSourceTx,destinationTx:record.destinationTx,candidate,authenticated,settlementCandidate,checks,detail:{inspection,evidence}});
 }catch(e){results.push({id:record.id,state:record.state,sourceTx:record.sourceTx,detail:{status:'inspection-required',reason:e instanceof Error?e.message:String(e)}});}
 }
 setResults(results);setStatus(results.length?'Read-only inspection completed.':'No recoverable EURC transfers on this device.');
 }catch(e){setResults([]);setStatus(e instanceof Error?e.message:'Recovery inspection failed');}finally{running.current=false;setBusy(false);if(queued.current){queued.current=false;void inspect();}}
 },[]);
 useEffect(()=>{void inspect();const refresh=()=>{if(document.visibilityState==='visible')void inspect();};const timer=window.setInterval(()=>{if(!running.current)refresh();},120000);window.addEventListener('focus',refresh);window.addEventListener('circle-history-refresh',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('circle-history-refresh',refresh);};},[inspect]);
 return <div><h3>EURC recovery</h3><p>Automatically inspect existing transfers and wallet batches while the dashboard is visible. Verified source transaction hashes may be recovered into local history. No new transfer is submitted. Forward retry remains disabled pending trusted on-chain verification.</p><button disabled={busy} onClick={inspect}>{busy?'Inspecting…':'Inspect EURC recovery'}</button>{status&&<p role="status">{status}</p>}{results.map(record=><article className="quote-card" key={record.id}><div className="quote-caption">EURC · Mainnet recovery history</div><h4>{record.state}</h4><p style={{overflowWrap:'anywhere'}}>{record.id}</p>{record.sourceTx&&<p style={{overflowWrap:'anywhere'}}>Source transaction: {record.sourceTx}</p>}{record.destinationTx&&<p style={{overflowWrap:'anywhere'}}>Destination transaction: {record.destinationTx}</p>}<p role="status">{record.settlementCandidate?'Journal-bound settlement candidate matched — final authorization pending.':record.authenticated?'Authenticated evidence matched — final settlement authorization pending.':record.candidate?'Delivery evidence matched — settlement verification pending.':'Recovery evidence incomplete or unresolved.'}</p>{record.checks&&<ul>{record.checks.map(check=><li key={check.label}>{check.label}: {check.matched?'Matched':'Pending or unresolved'}</li>)}</ul>}<details><summary>Read-only recovery evidence</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(record.detail,(_key,value)=>typeof value==='bigint'?value.toString():value,2)}</pre></details><p>Retry not authorized. No settlement inferred.</p></article>)}</div>;
}
