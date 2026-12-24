import {useState,useEffect,useRef} from 'react';
import {validateStablecoinAmount} from './protocol/bridgeKit';
import {formatUnits,type Address,type Hex,type EIP1193Provider} from 'viem';
import {conventionalRecords,conventionalUsdcRoute,currentWallet,quoteConventional,maxConventional,beginConventional,continueConventional,recoverConventionalHash,cancelConventional,type ConventionalReview,type ConventionalRecord,type Speed} from './protocol/conventionalCctp';
const name=(d:number)=>d===6?'Base':'Ethereum';
const explorer=(d:number,h:string)=>(d===6?'https://basescan.org/tx/':'https://etherscan.io/tx/')+h;
function walletProvider(){const p=(window as Window & {ethereum?:EIP1193Provider}).ethereum;if(!p)throw Error('Open in your EVM wallet browser');return p;}
const formatFee=(s:string)=>formatUnits(BigInt(s),6);
export function ConventionalTransfer({source,destination,asset,amount,setAmount}:{source:number;destination:number;asset:string;amount:string;setAmount:(v:string)=>void}){
 const [speed,setSpeed]=useState<Speed>('SLOW');
 const [wallet,setWallet]=useState<Address>();
 const [review,setReview]=useState<ConventionalReview>();
 const [rows,setRows]=useState<ConventionalRecord[]>([]);
 const [hash,setHash]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const lock=useRef(false);
 const supported=conventionalUsdcRoute({asset,source,destination,protocol:'CCTP_V2',speed});
 const outstanding=rows.find(r=>!['settled','cancelled'].includes(r.phase));
 function refresh(){try{setRows(conventionalRecords());}catch(e){setStatus('History unavailable: '+String(e));}}
 useEffect(()=>{refresh();const sync=()=>{refresh();try{void currentWallet(walletProvider()).then(setWallet,()=>setWallet(undefined));}catch{setWallet(undefined);}};try{sync();}catch{/* Wallet browser not available. */}window.addEventListener('storage',refresh);window.addEventListener('focus',sync);window.addEventListener('circle-history-refresh',refresh);return()=>{window.removeEventListener('storage',refresh);window.removeEventListener('focus',sync);window.removeEventListener('circle-history-refresh',refresh);};},[]);
 useEffect(()=>setReview(undefined),[source,destination,asset,amount,speed,wallet]);
 async function act(fn:()=>Promise<unknown>,message:string){if(lock.current)return;lock.current=true;setBusy(true);setStatus(message);try{const result=await fn();if(typeof result==='string')setStatus(result.startsWith('0x')?'Broadcast: '+result+' — refresh or continue when confirmed.':result);else setStatus('Ready.');}catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:String(e));}finally{refresh();setBusy(false);lock.current=false;}}
 function reviewValid(r:ConventionalReview){return supported&&r.source===source&&r.destination===destination&&r.wallet===wallet&&r.amount===amount&&r.speed===speed;}
 return <div className="conventional-transfer">
 {supported&&<><p>USDC CCTP V2 mainnet · {name(source)} → {name(destination)}. Standard and Fast available subject to Circle limits, balance, network availability and gas.</p>
 <label>Transfer speed<select value={speed} disabled={busy||!!outstanding} onChange={e=>setSpeed(e.target.value==='FAST'?'FAST':'SLOW')}><option value="SLOW">Standard — hard source finality</option><option value="FAST">Fast — early Circle attestation</option></select></label>
 <button disabled={busy} onClick={()=>void act(async()=>{setWallet(await currentWallet(walletProvider(),true));return 'Wallet connected';},'Connecting wallet…')}>{wallet?'Wallet connected':'Connect wallet'}</button>
 {wallet&&<p style={{overflowWrap:'anywhere'}}>Sender and recipient: {wallet}</p>}
 <button disabled={busy||!wallet||!!outstanding} onClick={()=>void act(async()=>{if(!wallet)throw Error('Connect wallet');const maximum=await maxConventional(source,destination,speed,wallet);setAmount(maximum);return 'Maximum available: '+maximum+' USDC';},'Checking balance and Circle limits…')}>Max available</button>
 <button disabled={busy||!wallet||!!outstanding} onClick={()=>void act(async()=>{if(!wallet||await currentWallet(walletProvider())!==wallet)throw Error('Wallet changed');setReview(await quoteConventional(source,destination,speed,wallet,amount));return 'Review the transfer details before signing.';},'Checking route, balance and fees on independent RPCs…')}>Review transfer</button>
 {review&&reviewValid(review)&&<div className="quote-card"><div className="quote-caption">Review {review.speed==='FAST'?'Fast':'Standard'} mainnet transfer</div><div className="quote-amount">{review.amount} USDC</div><div className="quote-route">{name(review.source)} → {name(review.destination)}</div><p style={{overflowWrap:'anywhere'}}>Recipient: {review.wallet}</p><dl><dt>Maximum Circle fee</dt><dd>{formatFee(review.maxFee)} USDC</dd><dt>Minimum amount received</dt><dd>{formatUnits(validateStablecoinAmount(review.amount)-BigInt(review.maxFee),6)} USDC</dd><dt>Network gas</dt><dd>Estimated and checked before each wallet request; paid separately in ETH on both networks.</dd></dl><button disabled={busy||!!outstanding} onClick={()=>void act(async()=>{const approved=review;if(!reviewValid(approved))throw Error('Review changed');setReview(undefined);return beginConventional(walletProvider(),approved);},'Preparing exact wallet transaction…')}>Transfer USDC</button></div>}
 <p>Only the connected wallet can sign. Approval is limited to the exact reviewed amount. Do not share keys or approve unexpected wallet requests.</p></>}
 {!supported&&<p>Mainnet execution unavailable for this route. USDC Base ↔ Ethereum only; other assets and networks remain locked.</p>}
 {outstanding&&<div className="quote-card"><h3>Resume existing USDC transfer</h3><p>{outstanding.amount} USDC · {name(outstanding.source)} → {name(outstanding.destination)} · {outstanding.speed==='FAST'?'Fast':'Standard'}</p><p style={{overflowWrap:'anywhere'}}>Recipient: {outstanding.wallet}</p><p>Maximum fee: {formatFee(outstanding.maxFee)} USDC</p>
 {outstanding.pending?<><p>Wallet request outcome unknown. Locate the transaction in your wallet and enter its hash. Never repeat the burn.</p><label>Transaction hash<input value={hash} onChange={e=>setHash(e.target.value)} disabled={busy}/></label><button disabled={busy||!/^0x[0-9a-f]{64}$/i.test(hash)} onClick={()=>void act(async()=>{await recoverConventionalHash(outstanding.id,hash as Hex);setHash('');return 'Reserved transaction recovered.';},'Verifying the reserved transaction on both RPCs…')}>Recover transaction hash</button></>:<><button disabled={busy} onClick={()=>void act(()=>continueConventional(walletProvider(),outstanding.id),outstanding.mintHash?'Verifying destination settlement…':outstanding.sourceHash?'Checking Circle attestation and mint eligibility…':'Checking exact approval and burn…')}>{outstanding.mintHash?'Verify settlement':outstanding.sourceHash?'Check attestation / mint':'Continue approval / burn'}</button>{!outstanding.sourceHash&&<button disabled={busy} onClick={()=>void act(()=>cancelConventional(outstanding.id),'Cancelling unburned transfer…')}>Cancel unburned transfer</button>}</>}
 <p>Keep this page's local history until the transfer is complete. If attestation is pending, wait and check again; do not create another burn.</p></div>}
 <p role="status" style={{overflowWrap:'anywhere'}}>{status}</p>
 {rows.length>0&&<details open={!!outstanding}><summary>Conventional mainnet transfer history</summary>{rows.map(r=><div key={r.id}><p>{r.amount} USDC · {name(r.source)} → {name(r.destination)} · {r.phase}</p>{r.approvalHash&&<p><a href={explorer(r.source,r.approvalHash)} target="_blank" rel="noreferrer">Approval transaction</a></p>}{r.sourceHash&&<p style={{overflowWrap:'anywhere'}}><a href={explorer(r.source,r.sourceHash)} target="_blank" rel="noreferrer">Burn: {r.sourceHash}</a></p>}{r.mintHash&&<p style={{overflowWrap:'anywhere'}}><a href={explorer(r.destination,r.mintHash)} target="_blank" rel="noreferrer">Mint: {r.mintHash}</a></p>}</div>)}</details>}
 </div>;
}
