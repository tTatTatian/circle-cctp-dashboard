import {lookupTestnetAttestation} from './protocol/attestation';
import {useEffect,useState} from 'react';
import {TransferJournal} from './protocol/journal';
import type {TransferRecord} from './protocol/lifecycle';
function RecoveryStatus({hash}:{hash:string}){
 const [status,setStatus]=useState('Checking Circle attestation…');
 useEffect(()=>{let stopped=false;let timer:number;let controller:AbortController;
 async function check(){controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),15000);
 try{const response=await lookupTestnetAttestation(6,hash,controller.signal) as {messages:{status?:string;attestation?:string}[]};
 if(!stopped)setStatus(response.messages.length===0?'Awaiting Circle message':response.messages.length!==1?'Multiple messages; manual inspection required':response.messages[0].status==='complete'&&/^0x[0-9a-fA-F]+$/.test(response.messages[0].attestation??'')?'Attestation available — destination settlement not verified':'Circle status: '+(response.messages[0].status??'Unknown'));
 }catch{if(!stopped)setStatus('Attestation lookup unavailable; retrying automatically');}
 finally{window.clearTimeout(timeout);if(!stopped)timer=window.setTimeout(check,15000);}}
 void check();return()=>{stopped=true;window.clearTimeout(timer);controller?.abort();};
 },[hash]);
 return <div><p role="status">{status}</p><a target="_blank" rel="noreferrer" href={'https://iris-api-sandbox.circle.com/v2/messages/6?transactionHash='+hash}>View Circle attestation</a><p>Destination mint and settlement require independent verification. No new burn will be submitted.</p></div>;
}
export function TransferHistory(){
 const [records,setRecords]=useState<TransferRecord[]>([]);
 const [error,setError]=useState('');
 function refresh(){try{setRecords(new TransferJournal(window.localStorage).list());setError('');}catch{setRecords([]);setError('Transfer history unavailable. Preserve local data for manual recovery.');}}
 useEffect(()=>{refresh();const timer=window.setInterval(refresh,2000);window.addEventListener('storage',refresh);window.addEventListener('focus',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('storage',refresh);window.removeEventListener('focus',refresh);};},[]);
 return <section><h2>Transfer history</h2><button onClick={refresh}>Refresh history</button>{error?<p role="alert">{error}</p>:records.length===0?<p>No transfers recorded.</p>:records.map(record=><article className="quote-card" key={record.id}><div className="quote-caption">Local transfer record</div><h3>{record.state}</h3><details className="quote-details"><summary>Transaction details</summary><p style={{overflowWrap:"anywhere"}}>{record.id}</p>{record.sourceTx&&<p style={{overflowWrap:'anywhere'}}>Source transaction: <a href={'https://sepolia.basescan.org/tx/'+record.sourceTx} target="_blank" rel="noreferrer">{record.sourceTx}</a></p>}{record.destinationTx&&<p style={{overflowWrap:'anywhere'}}>Destination transaction: <a href={'https://sepolia.etherscan.io/tx/'+record.destinationTx} target="_blank" rel="noreferrer">{record.destinationTx}</a></p>}</details>{['authorized','submitted','recovery-required'].includes(record.state)&&<div><p>Recovery inspection required. Do not submit another burn.</p>{record.sourceTx&&/^0x[0-9a-fA-F]{64}$/.test(record.sourceTx)&&<RecoveryStatus hash={record.sourceTx}/>}</div>}</article>)}<small>Local records are not independent settlement proof. Automatic retry is disabled.</small></section>;
}
