import {useEffect,useState} from 'react';
import {TransferJournal} from './protocol/journal';
import type {TransferRecord} from './protocol/lifecycle';
export function TransferHistory(){
 const [records,setRecords]=useState<TransferRecord[]>([]);
 const [error,setError]=useState('');
 function refresh(){try{setRecords(new TransferJournal(window.localStorage).list());setError('');}catch{setRecords([]);setError('Transfer history unavailable. Preserve local data for manual recovery.');}}
 useEffect(()=>{refresh();const timer=window.setInterval(refresh,2000);window.addEventListener('storage',refresh);window.addEventListener('focus',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('storage',refresh);window.removeEventListener('focus',refresh);};},[]);
 return <section><h2>Transfer history</h2><button onClick={refresh}>Refresh history</button>{error?<p role="alert">{error}</p>:records.length===0?<p>No transfers recorded.</p>:records.map(record=><article className="quote-card" key={record.id}><div className="quote-caption">Local transfer record</div><h3>{record.state}</h3><details className="quote-details"><summary>Transaction details</summary><p style={{overflowWrap:"anywhere"}}>{record.id}</p>{record.sourceTx&&<p style={{overflowWrap:'anywhere'}}>Source transaction: <a href={'https://sepolia.basescan.org/tx/'+record.sourceTx} target="_blank" rel="noreferrer">{record.sourceTx}</a></p>}{record.destinationTx&&<p style={{overflowWrap:'anywhere'}}>Destination transaction: <a href={'https://sepolia.etherscan.io/tx/'+record.destinationTx} target="_blank" rel="noreferrer">{record.destinationTx}</a></p>}</details>{['authorized','submitted','recovery-required'].includes(record.state)&&<p>Recovery inspection required. Do not submit another burn.</p>}</article>)}<small>Local records are not independent settlement proof. Automatic retry is disabled.</small></section>;
}
