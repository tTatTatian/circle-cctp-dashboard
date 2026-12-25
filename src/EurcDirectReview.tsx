import {useEffect,useState} from 'react';
import {formatEther,formatUnits,parseEther,type Address,type EIP1193Provider} from 'viem';
import {currentWallet} from './protocol/conventionalCctp';
import {inspectEurcDirectPreflight} from './protocol/eurcDirectPreflight';
import {readUnifiedHistory} from './protocol/history';
const name=(domain:number)=>domain===6?'Base':'Ethereum';
function walletProvider(){const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;if(!provider)throw Error('Open in your EVM wallet browser');return provider;}
export function EurcDirectReview({source,destination,amount}:{source:number;destination:number;amount:string}){
 const [wallet,setWallet]=useState<Address>();
 const [speed,setSpeed]=useState<'SLOW'|'FAST'>('SLOW');
 const [cap,setCap]=useState('');
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [revision,setRevision]=useState(0);
 const [report,setReport]=useState<{cap:string;data:Awaited<ReturnType<typeof inspectEurcDirectPreflight>>}>();
 useEffect(()=>{let disposed=false;const sync=()=>{try{void currentWallet(walletProvider()).then(w=>{if(!disposed)setWallet(w);},()=>{if(!disposed)setWallet(undefined);});}catch{if(!disposed)setWallet(undefined);}};
 const changed=()=>setRevision(v=>v+1);
 sync();window.addEventListener('focus',sync);window.addEventListener('circle-history-refresh',changed);window.addEventListener('storage',changed);
 return()=>{disposed=true;window.removeEventListener('focus',sync);window.removeEventListener('circle-history-refresh',changed);window.removeEventListener('storage',changed);};},[]);
 useEffect(()=>{setReport(undefined);setStatus('');},[wallet,source,destination,amount,speed,cap]);
 const supported=[0,6].includes(source)&&[0,6].includes(destination)&&source!==destination;
 const data=report?.data;
 const current=report&&data&&report.cap===cap&&data.request.source===source&&data.request.destination===destination&&data.request.amount===amount&&data.request.speed===speed&&data.request.wallet===wallet?data:undefined;
 const history=wallet?readUnifiedHistory(window.localStorage).records.filter(r=>r.asset==='EURC'&&r.wallet?.toLowerCase()===wallet.toLowerCase()):[];
 async function connect(){setBusy(true);try{setWallet(await currentWallet(walletProvider(),true));setStatus('Wallet connected');}catch(e){setStatus(e instanceof Error?e.message:'Wallet unavailable');}finally{setBusy(false);}}
 async function inspect(){
 if(!wallet||!supported||busy)return;
 setBusy(true);setReport(undefined);setStatus('Checking Circle registry, contract identities, balances and exact quote with independent RPCs…');
 try{
 if(!/^\d+(?:\.\d{1,18})?$/.test(cap)||parseEther(cap)<=0n)throw Error('Enter a positive maximum Circle protocol fee in ETH');
 const provider=walletProvider();
 if(await currentWallet(provider)!==wallet)throw Error('Wallet changed');
 const data=await inspectEurcDirectPreflight({source,destination,wallet,recipient:wallet,amount,speed},parseEther(cap));
 if(await currentWallet(provider)!==wallet)throw Error('Wallet changed');
 setReport({cap,data});setStatus('Read-only observations returned. EURC signing remains disabled.');
 }catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'EURC preflight unavailable');}
 finally{setBusy(false);}
 }
 if(!supported)return <p>Direct EURC review currently supports Base ↔ Ethereum only.</p>;
 return <section className="quote-card"><h3>EURC direct transfer review</h3><p>Circle Iris quote · No application markup or Superbridge routing fee. This review cannot sign or broadcast.</p><label>Transfer speed<select value={speed} disabled={busy} onChange={e=>setSpeed(e.target.value==='FAST'?'FAST':'SLOW')}><option value="SLOW">Standard</option><option value="FAST">Fast</option></select></label><button disabled={busy} onClick={()=>void connect()}>{wallet?'Wallet connected':'Connect wallet'}</button>{wallet&&<p style={{overflowWrap:'anywhere'}}>Sender and recipient: {wallet}</p>}
 <label>Maximum Circle protocol fee (ETH)<input value={cap} inputMode="decimal" placeholder="Enter fee limit" disabled={busy} onChange={e=>setCap(e.target.value)}/></label><button disabled={busy||!wallet||!cap} onClick={()=>void inspect()}>{busy?'Checking…':'Verify and review EURC transfer'}</button>
 {status&&<p role="status">{status}</p>}
 {current&&<div><h4>{current.request.amount} EURC · {name(source)} → {name(destination)} · {speed==='FAST'?'Fast':'Standard'}</h4><dl><dt>EURC balance</dt><dd>{formatUnits(current.wallet.balance,6)}</dd><dt>Circle native fee</dt><dd>{formatEther(current.plan.nativeFeeWei)} ETH</dd><dt>Fast capacity</dt><dd>{current.fastCapacity===null?'Not required':formatUnits(current.fastCapacity,6)+' EURC'}</dd><dt>Exact simulation</dt><dd>{current.action==='approval'?'Approval only — transfer needs a fresh simulation after approval':'Transfer call corroborated by independent RPCs'}</dd><dt>Estimated action gas incl. Base data fee</dt><dd>{formatEther(current.gas.estimatedTotalWei-current.gas.nativeFeeWei)} ETH</dd><dt>Combined transfer estimate</dt><dd>{current.fullTransferFeeEstimateAvailable?formatEther(current.gas.estimatedTotalWei)+' ETH':'Unavailable until exact token allowance is present'}</dd><dt>Source and destination identity</dt><dd>Corroborated</dd></dl>{!current.gas.strictFutureL1CeilingVerified&&<p>Base L1 data fee is an estimate, not a guaranteed future ceiling.</p>}<p>Quote signer, fee arguments and expiry independently corroborated. Execution and settlement release checks remain pending.</p></div>}
 {wallet&&<div key={revision}><h4>Connected wallet EURC history</h4>{history.length===0?<p>No saved EURC transfers in this browser.</p>:history.map(r=><article key={r.id}><p>{r.amount??''} EURC · {r.state==='settled'?'Completed':r.state}</p>{r.sourceTx&&<p style={{overflowWrap:'anywhere'}}>Source: {r.sourceTx}</p>}{r.destinationTx&&<p style={{overflowWrap:'anywhere'}}>Destination: {r.destinationTx}</p>}</article>)}<button onClick={()=>{setRevision(v=>v+1);document.getElementById('eurc-recovery')?.scrollIntoView({behavior:'smooth'});}}>Open EURC recovery</button></div>}
 </section>;
}
