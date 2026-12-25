import {ChoiceGroup} from './ChoiceGroup';
import {Fragment,useEffect,useState} from 'react';
import {formatEther,formatUnits,parseEther,type Address,type EIP1193Provider,type Hex} from 'viem';
import {readEthUsdRate,formatEthUsd,type EthUsdRate} from './protocol/ethUsdDisplay';
import {currentWallet} from './protocol/conventionalCctp';
import {inspectEurcDirectPreflight,inspectEurcProtocolFee} from './protocol/eurcDirectPreflight';
import {eurcSourceRouteEnabled,eurcManualExecutionEnabled,directEurcPending,reconcileEurcSourceReservation,submitReviewedEurcSource} from './protocol/eurcSourceExecution';
import {eurcDirectRedemptionEnabled,reviewDirectEurcRedemption,submitDirectEurcRedemption,type EurcRedemptionReview} from './protocol/eurcDirectRedemption';
import {discoverDirectEurcDestination} from './protocol/eurcDirectDestinationDiscovery';
import {getEurcDirectForwardStatus,type EurcForwardStatus} from './protocol/eurcDirectForwardStatus';
import {TransferJournal} from './protocol/journal';
import {readUnifiedHistory} from './protocol/history';
const name=(domain:number)=>domain===6?'Base':'Ethereum';
function walletProvider(){const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;if(!provider)throw Error('Open in your EVM wallet browser');return provider;}
export function EurcDirectReview({source,destination,amount}:{source:number;destination:number;amount:string}){
 const [wallet,setWallet]=useState<Address>();
 const [speed,setSpeed]=useState<'SLOW'|'FAST'>('SLOW');
 const [delivery,setDelivery]=useState<'forward'|'manual'>('forward');
 const [manualAck,setManualAck]=useState(false);
 const [cap,setCap]=useState('');
 const [usdRate,setUsdRate]=useState<EthUsdRate>();
 const [feeQuote,setFeeQuote]=useState<Awaited<ReturnType<typeof inspectEurcProtocolFee>>>();
 const [baseDataFeeAck,setBaseDataFeeAck]=useState(false);
 const [recoveryHash,setRecoveryHash]=useState('');
 const [destinationHash,setDestinationHash]=useState('');
 const [ethereumArchive,setEthereumArchive]=useState('');
 const [baseArchive,setBaseArchive]=useState('');
 const [redemptionCap,setRedemptionCap]=useState('');
 const [redemptionFeeAck,setRedemptionFeeAck]=useState(false);
 const [redemptionReview,setRedemptionReview]=useState<EurcRedemptionReview>();
 const [forward,setForward]=useState<{hash:string;status?:EurcForwardStatus;error?:string}>();
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [revision,setRevision]=useState(0);
 const [report,setReport]=useState<{cap:string;data:Awaited<ReturnType<typeof inspectEurcDirectPreflight>>}>();
 useEffect(()=>{let disposed=false;const sync=()=>{try{void currentWallet(walletProvider()).then(w=>{if(!disposed)setWallet(w);},()=>{if(!disposed)setWallet(undefined);});}catch{if(!disposed)setWallet(undefined);}};
 const changed=()=>setRevision(v=>v+1);
 sync();window.addEventListener('focus',sync);window.addEventListener('circle-history-refresh',changed);window.addEventListener('storage',changed);
 return()=>{disposed=true;window.removeEventListener('focus',sync);window.removeEventListener('circle-history-refresh',changed);window.removeEventListener('storage',changed);};},[]);
 useEffect(()=>{setFeeQuote(undefined);setCap('');setReport(undefined);setStatus('');setBaseDataFeeAck(false);setManualAck(false);},[wallet,source,destination,amount,speed,delivery]);
 const sourceEnabled=eurcSourceRouteEnabled(source,destination)&&(delivery!=='manual'||eurcManualExecutionEnabled);
 const supported=[0,6].includes(source)&&[0,6].includes(destination)&&source!==destination;
 const currentFee=feeQuote&&feeQuote.quote.request.source===source&&feeQuote.quote.request.destination===destination&&feeQuote.quote.request.amount===amount&&feeQuote.quote.request.speed===speed&&(feeQuote.quote.request.delivery??'forward')===delivery&&feeQuote.quote.request.wallet===wallet?feeQuote:undefined;
 useEffect(()=>{let cancelled=false;setUsdRate(undefined);if(currentFee)void readEthUsdRate(source).then(r=>{if(!cancelled)setUsdRate(r);},()=>{});return()=>{cancelled=true;};},[source,currentFee?.quote.requestedAt]);
 const money=(wei:bigint)=>formatEther(wei)+' ETH · '+formatEthUsd(wei,usdRate);
 const data=report?.data;
 const current=report&&data&&report.cap===cap&&data.request.source===source&&data.request.destination===destination&&data.request.amount===amount&&data.request.speed===speed&&(data.request.delivery??'forward')===delivery&&data.request.wallet===wallet?data:undefined;
 let pending:ReturnType<typeof directEurcPending>=[],pendingError='';
 if(wallet)try{pending=directEurcPending(window.localStorage,wallet);}catch(e){pendingError=e instanceof Error?e.message:'EURC pending state unavailable';}
 const activeSource=pending.find(p=>p.record.sourceTx);
 const activeHash=activeSource?.record.sourceTx,activeDomain=activeSource?.intent.route.source;
 useEffect(()=>{
 let cancelled=false,timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined;
 setForward(undefined);setDestinationHash('');setRedemptionReview(undefined);setEthereumArchive('');setBaseArchive('');
 if(!activeHash||activeDomain===undefined)return;
 const poll=async()=>{
 let delay=60000;
 if(document.visibilityState!=='hidden'){
  controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),15000);
  try{const status=await getEurcDirectForwardStatus(activeDomain,activeHash as Hex,controller.signal);if(!cancelled)setForward({hash:activeHash,status});}
  catch(e){const error=e instanceof Error?e.message:'Circle forwarding status unavailable';if(/rate limited/i.test(error))delay=300000;if(!cancelled)setForward(old=>({hash:activeHash,status:old?.hash===activeHash?old.status:undefined,error}));}
  finally{clearTimeout(timeout);}
 }
 if(!cancelled)timer=setTimeout(poll,delay);
 };
 void poll();return()=>{cancelled=true;controller?.abort();if(timer!==undefined)clearTimeout(timer);};
 },[activeHash,activeDomain]);
 const history=wallet?readUnifiedHistory(window.localStorage).records.filter(r=>r.asset==='EURC'&&r.wallet?.toLowerCase()===wallet.toLowerCase()):[];
 async function connect(){setBusy(true);try{setWallet(await currentWallet(walletProvider(),true));setStatus('Wallet connected');}catch(e){setStatus(e instanceof Error?e.message:'Wallet unavailable');}finally{setBusy(false);}}
 async function calculateFee(){
 if(!wallet||!supported||busy)return;
 setBusy(true);setFeeQuote(undefined);setCap('');setReport(undefined);setStatus('Calculating and verifying the current Circle fee…');
 try{
 const provider=walletProvider();
 if(await currentWallet(provider)!==wallet)throw Error('Wallet changed');
 const result=await inspectEurcProtocolFee({source,destination,wallet,recipient:wallet,amount,speed,delivery});
 if(await currentWallet(provider)!==wallet)throw Error('Wallet changed');
 setFeeQuote(result);setCap(formatEther(result.plan.nativeFeeWei));setStatus('Circle fee calculated. Keep the suggested maximum or enter your own limit, then verify and review.');
 }catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Circle fee quote unavailable');}
 finally{setBusy(false);}
 }
 async function inspect(){
 if(!wallet||!supported||busy||!currentFee)return;
 setBusy(true);setReport(undefined);setStatus('Checking Circle registry, contract identities, balances and exact quote with independent RPCs…');
 try{
 if(!/^\d+(?:\.\d{1,18})?$/.test(cap))throw Error('Enter a valid maximum Circle protocol fee in ETH');
 if(parseEther(cap)<currentFee.plan.nativeFeeWei)throw Error('Your limit is lower than the calculated Circle fee');
 if(Date.now()-currentFee.quote.requestedAt>120000)throw Error('Circle fee quote expired; calculate again');
 const provider=walletProvider();
 if(await currentWallet(provider)!==wallet)throw Error('Wallet changed');
 const data=await inspectEurcDirectPreflight({source,destination,wallet,recipient:wallet,amount,speed,delivery},parseEther(cap),currentFee.quote);
 if(await currentWallet(provider)!==wallet)throw Error('Wallet changed');
 setReport({cap,data});setStatus(!data.funding.sufficient?'Quote and gas estimate available. Add the ETH shown below before signing.':sourceEnabled?'Review ready. Check the exact fee and action before opening your wallet.':'Read-only observations returned. EURC signing remains disabled.');
 }catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'EURC preflight unavailable');}
 finally{setBusy(false);}
 }
 async function switchSource(){
 if(busy)return;setBusy(true);setReport(undefined);
 try{await walletProvider().request({method:'wallet_switchEthereumChain',params:[{chainId:source===6?'0x2105':'0x1'}]});setStatus('Source network selected. Verify a fresh quote.');}
 catch(e){setStatus(e instanceof Error?e.message:'Wallet network switch unavailable');}finally{setBusy(false);}
 }
 async function submit(){
 if(!current||busy||!sourceEnabled||!current.funding.sufficient||delivery==='manual'&&!manualAck)return;
 setBusy(true);setStatus('Rechecking the exact reviewed action and reserving it before requesting wallet confirmation…');
 try{
 const result=await submitReviewedEurcSource(walletProvider(),current,parseEther(cap),baseDataFeeAck);
 setStatus((result.action==='approval'?'Approval submitted: ':'EURC source transfer submitted: ')+result.hash+' — await independent confirmation; never repeat an unresolved request.');
 }catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Wallet outcome uncertain; inspect the original request.');}
 finally{setReport(undefined);setRevision(v=>v+1);setBusy(false);}
 }
 async function reconcile(id:string,action:'approval'|'transfer',hash?:string){
 if(busy)return;setBusy(true);setStatus('Verifying original wallet transaction on two independent RPCs…');
 try{const result=await reconcileEurcSourceReservation(walletProvider(),id,action,hash??recoveryHash);setStatus(action==='approval'?'Exact approval finalized. Review the same EURC amount and route to transfer.':'Source transaction finalized. Await Circle forwarding and reconcile destination delivery.');setRecoveryHash('');}
 catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Original transaction verification unavailable');}
 finally{setRevision(v=>v+1);setReport(undefined);setBusy(false);}
 }
 async function reconcileReverted(id:string,action:'approval'|'transfer',hash?:string){
 if(busy||!wallet)return;setBusy(true);setStatus('Checking whether the exact original transaction reverted and finalized…');
 try{if(await currentWallet(walletProvider())!==wallet)throw Error('Wallet changed');
 await new TransferJournal(window.localStorage,'mainnet').reconcileFinalizedEurcSourceRevert(id,action,hash??recoveryHash.trim(),wallet);
 setStatus('Original source revert independently finalized. A fresh review is allowed.');setRecoveryHash('');window.dispatchEvent(new Event('circle-history-refresh'));}
 catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Revert not proven; keep original request.');}
 finally{setRevision(v=>v+1);setReport(undefined);setBusy(false);}
 }
 async function reviewRedemption(id:string){
 if(busy||!wallet)return;setBusy(true);setRedemptionReview(undefined);setStatus('Checking official attestation, unused destination nonce, exact receiveMessage simulation and network fees…');
 try{if(await currentWallet(walletProvider())!==wallet)throw Error('Wallet changed');
 if(redemptionCap&&(!/^\d+(?:\.\d{1,18})?$/.test(redemptionCap)||parseEther(redemptionCap)<=0n))throw Error('Enter a positive destination gas fee cap or leave blank to calculate');
 const report=await reviewDirectEurcRedemption(id,wallet,redemptionCap?parseEther(redemptionCap):undefined);setRedemptionCap(formatEther(report.maxFeeWei));setRedemptionReview(report);void readEthUsdRate(report.intent.destination).then(setUsdRate,()=>{});setStatus('Destination redemption simulation returned. No transaction submitted.');
 }catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Redemption review unavailable');}finally{setBusy(false);}
 }
 async function switchDestination(domain:number){
 if(busy)return;setBusy(true);try{await walletProvider().request({method:'wallet_switchEthereumChain',params:[{chainId:domain===6?'0x2105':'0x1'}]});setStatus('Destination network selected. Review fresh redemption details.');setRedemptionReview(undefined);}
 catch(e){setStatus(e instanceof Error?e.message:'Destination switch unavailable');}finally{setBusy(false);}
 }
 async function submitRedemption(){
 if(busy||!redemptionReview||!eurcDirectRedemptionEnabled||!eurcSourceRouteEnabled(redemptionReview.intent.source,redemptionReview.intent.destination))return;setBusy(true);setStatus('Revalidating reviewed redemption and reserving the original destination nonce…');
 try{const result=await submitDirectEurcRedemption(walletProvider(),redemptionReview,redemptionFeeAck);setDestinationHash(result.destinationCandidate);setStatus('Destination redemption submitted: '+result.destinationCandidate+'. Await authenticated settlement.');}
 catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Destination wallet outcome uncertain; do not repeat.');}
 finally{setRedemptionReview(undefined);setRevision(v=>v+1);setBusy(false);}
 }
 async function findDestination(id:string){
 if(busy||!wallet)return;setBusy(true);setStatus('Verifying original source and searching finalized destination nonce logs…');
 try{const found=await discoverDirectEurcDestination(id,wallet,2000,(done,total)=>setStatus('Destination nonce scan '+done+' / '+total+' finalized blocks'));
 if(found.candidate){setDestinationHash(found.candidate);setStatus('Destination candidate found. Authenticate settlement before treating it as completed.');}
 else setStatus('No matching destination nonce in the scanned finalized range. Wait for forwarding or inspect the original transaction.');
 }catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Destination scan unavailable');}
 finally{setBusy(false);}
 }
 async function settle(id:string){
 if(busy)return;setBusy(true);setStatus('Authenticating original source, attestation and destination settlement…');
 try{if(await currentWallet(walletProvider())!==wallet)throw Error('Wallet changed');
 await new TransferJournal(window.localStorage,'mainnet').settleAuthenticatedEurc(id,destinationHash.trim()||undefined,{ethereum:ethereumArchive,base:baseArchive});
 setStatus('EURC settlement independently authenticated and history updated.');setDestinationHash('');window.dispatchEvent(new Event('circle-history-refresh'));}
 catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Settlement not yet authenticated. Preserve original hashes.');}
 finally{setEthereumArchive('');setBaseArchive('');setRevision(v=>v+1);setBusy(false);}
 }
 if(!supported)return <p>Direct EURC review currently supports Base ↔ Ethereum only.</p>;
 return <section className="execution-panel"><h3 className="visually-hidden">EURC transfer options</h3>{!sourceEnabled&&<p>Read-only until the source execution release gate passes.</p>}<details className="transfer-options"><summary><span>Transfer settings</span><strong>{speed==='FAST'?'Fast':'Standard'} · {delivery==='forward'?'Automatic':'Manual'}</strong></summary><ChoiceGroup<'SLOW'|'FAST'> legend="Transfer speed" value={speed} disabled={busy} onChange={setSpeed} choices={[{value:'SLOW',label:'Standard',description:'Full source finality'},{value:'FAST',label:'Fast',description:'Earlier attestation'}]}/><ChoiceGroup<'forward'|'manual'> legend="Destination delivery" value={delivery} disabled={busy} onChange={setDelivery} choices={[{value:'forward',label:'Automatic',description:'Circle forwarding'},{value:'manual',label:'Manual',description:eurcManualExecutionEnabled?'Lower upfront fee':'Quote only'}]}/>{delivery==='manual'&&<p>Pay the Circle protocol fee on {name(source)} and redeem the original attestation yourself on {name(destination)}. Destination ETH gas is separate; the total cost may not be lower.</p>}</details><button className="primary-action" disabled={busy} onClick={()=>void connect()}>{wallet?'Wallet connected':'Connect wallet'}</button>{wallet&&<><p style={{overflowWrap:'anywhere'}}>Sender and recipient: {wallet}</p>{sourceEnabled&&<button disabled={busy} onClick={()=>void switchSource()}>Switch wallet to {name(source)}</button>}</>}
 <p className="security-note">Real mainnet funds. Test with a small transfer first. No application amount cap; Circle and wallet limits apply.</p>{wallet&&<button className="primary-action" disabled={busy||!wallet} onClick={()=>void calculateFee()}>{busy?'Checking…':currentFee?'Recalculate Circle fee':'Calculate Circle fee'}</button>}
 {currentFee&&<><dl><dt>Total verified Circle fee</dt><dd>{money(currentFee.plan.nativeFeeWei)}</dd>{currentFee.plan.feeItems.map(item=><Fragment key={item.quoteType}><dt>{item.quoteType==='FORWARD'?'Circle destination forwarding':item.quoteType==='PRE_FINALITY'?'Circle Fast fee':'Circle protocol fee'}</dt><dd>{money(item.amount)}</dd></Fragment>)}<dt>Suggested maximum Circle fee</dt><dd>{money(currentFee.plan.nativeFeeWei)}</dd></dl><p>USD estimates use the latest available Chainlink ETH/USD price, for display only. No ETH balance is required for the fee quote. Network gas is estimated separately in the next step. Your maximum limits the Circle fee, not the network gas.</p><label>Maximum Circle protocol fee (ETH)<input value={cap} inputMode="decimal" placeholder="Use suggested maximum or enter your limit" disabled={busy} onChange={e=>{setCap(e.target.value);setReport(undefined);setBaseDataFeeAck(false);}}/></label><button className="primary-action" disabled={busy||!wallet||!cap} onClick={()=>void inspect()}>Verify and review EURC transfer</button></>}
 {status&&<p role="status">{status}</p>}
 {current&&<div><h4>{current.request.amount} EURC · {name(source)} → {name(destination)} · {speed==='FAST'?'Fast':'Standard'}</h4>{current.plan.amount>100000000n&&<p role="alert">Large EURC mainnet transfer. Verify the recipient, fees and delivery option; an end-to-end live wallet test is still recommended.</p>}<dl><dt>Wallet account</dt><dd>{current.wallet.account.kind==='EIP-7702'?'EIP-7702 delegated EOA — direct transaction':'EOA — direct transaction'}</dd><dt>EURC balance</dt><dd>{formatUnits(current.wallet.balance,6)}</dd><dt>Circle native fee</dt><dd>{money(current.plan.nativeFeeWei)}</dd><dt>Available source ETH</dt><dd>{money(current.wallet.nativeBalance)}</dd><dt>Required ETH for reviewed action and remaining Circle fee</dt><dd>{money(current.funding.minimumWei)}</dd><dt>Additional ETH needed</dt><dd>{money(current.funding.shortfallWei)}</dd><dt>Fast capacity</dt><dd>{current.fastCapacity===null?'Not required':formatUnits(current.fastCapacity,6)+' EURC'}</dd><dt>Exact simulation</dt><dd>{current.action==='approval'?'Approval only — transfer needs a fresh simulation after approval':'Transfer call corroborated by independent RPCs'}</dd><dt>Estimated action gas incl. Base data fee</dt><dd>{money(current.gas.estimatedTotalWei-current.gas.nativeFeeWei)}</dd><dt>Combined transfer estimate</dt><dd>{current.fullTransferFeeEstimateAvailable?money(current.gas.estimatedTotalWei):'Unavailable until exact token allowance is present'}</dd><dt>Source and destination identity</dt><dd>Corroborated</dd></dl>{!current.gas.strictFutureL1CeilingVerified&&<p>Base L1 data fee is an estimate, not a guaranteed future ceiling.</p>}<p>Quote signer, fee arguments and expiry independently corroborated.</p>{sourceEnabled?<>{delivery==='manual'&&<label><input type="checkbox" checked={manualAck} onChange={e=>setManualAck(e.target.checked)} disabled={busy}/> I will manually redeem on the destination chain and have ETH for destination gas.</label>}{source===6&&<label><input type="checkbox" checked={baseDataFeeAck} onChange={e=>setBaseDataFeeAck(e.target.checked)} disabled={busy}/> I understand Base L1 data fee may change before inclusion; the Circle fee and L2 gas request remain capped.</label>}<button disabled={busy||!current.funding.sufficient||delivery==='manual'&&!manualAck||source===6&&!baseDataFeeAck||Boolean(pendingError)} onClick={()=>void submit()}>{current.action==='approval'?'Confirm exact EURC approval in wallet':'Confirm EURC transfer in wallet'}</button></>:<p>Execution and settlement release checks remain pending.</p>}</div>}
 {pendingError&&<p role="alert">{pendingError}</p>}{pending.map(p=><article key={p.record.id} className="quote-card"><h4>Unresolved EURC source request</h4><p>{p.intent.review.amount} EURC · {name(p.intent.route.source)} → {name(p.intent.route.destination)} · {p.intent.route.speed==='FAST'?'Fast':'Standard'} · {p.intent.route.delivery==='manual'?'Manual redemption':'Automatic forwarding'}</p>{p.approval&&<p style={{overflowWrap:'anywhere'}}>Approval: {p.approval.hash??'Wallet hash not returned'} · {p.approval.finalizedBlockHash?'Finalized':'Verification pending'}</p>}{p.transfer&&<p style={{overflowWrap:'anywhere'}}>Transfer: {p.transfer.hash??'Wallet hash not returned'} · {p.transfer.finalizedBlockHash?'Finalized':'Verification pending'}</p>}{(p.approval&&!p.approval.finalizedBlockHash||p.transfer&&!p.transfer.finalizedBlockHash)&&<><label>Original wallet transaction hash (if missing)<input value={recoveryHash} onChange={e=>setRecoveryHash(e.target.value)} placeholder="0x…" disabled={busy}/></label>{p.approval&&!p.approval.finalizedBlockHash&&<button disabled={busy||!p.approval.hash&&!/^0x[0-9a-f]{64}$/i.test(recoveryHash.trim())} onClick={()=>void reconcile(p.record.id,'approval',p.approval?.hash)}>Verify original approval</button>}{p.approval&&!p.approval.finalizedBlockHash&&<button disabled={busy||!p.approval.hash&&!/^0x[0-9a-f]{64}$/i.test(recoveryHash.trim())} onClick={()=>void reconcileReverted(p.record.id,'approval',p.approval?.hash)}>Verify finalized approval revert</button>}{p.transfer&&!p.transfer.finalizedBlockHash&&<button disabled={busy||!p.transfer.hash&&!/^0x[0-9a-f]{64}$/i.test(recoveryHash.trim())} onClick={()=>void reconcile(p.record.id,'transfer',p.transfer?.hash)}>Verify original source transfer</button>}{p.transfer&&!p.transfer.finalizedBlockHash&&<button disabled={busy||!p.transfer.hash&&!/^0x[0-9a-f]{64}$/i.test(recoveryHash.trim())} onClick={()=>void reconcileReverted(p.record.id,'transfer',p.transfer?.hash)}>Verify finalized transfer revert</button>}</>}{p.record.sourceTx&&<>{forward?.hash===p.record.sourceTx&&<><p>Circle status: {forward.status?.attestation??'unknown'} · Forwarding: {forward.status?.forwardState??'unknown'} (not settlement proof)</p>{forward.error&&<p role="status">{forward.error}</p>}{forward.status?.destinationCandidate&&<><p style={{overflowWrap:'anywhere'}}>Unverified destination candidate: {forward.status.destinationCandidate}</p><button disabled={busy} onClick={()=>setDestinationHash(forward.status?.destinationCandidate??'')}>Use destination candidate</button></>}</>}<button disabled={busy} onClick={()=>void findDestination(p.record.id)}>Find finalized destination by exact nonce</button>{history.find(h=>h.id===p.record.id&&h.destinationTx)?.destinationTx&&<button disabled={busy} onClick={()=>setDestinationHash(history.find(h=>h.id===p.record.id)?.destinationTx??'')}>Use saved destination candidate</button>}<label>Circle destination transaction hash<input value={destinationHash} onChange={e=>setDestinationHash(e.target.value)} placeholder="0x…" disabled={busy}/></label><details><summary>Optional private archive verification</summary><p>Use your existing Chainstack archive endpoint only if public RPCs cannot supply complete evidence. The URL is used for this verification only and cleared afterwards; it is not stored. Your browser sends the request directly to Chainstack and consumes existing RPC allowance.</p><label>Ethereum private archive endpoint<input type="password" autoComplete="off" spellCheck={false} value={ethereumArchive} onChange={e=>setEthereumArchive(e.target.value)} disabled={busy}/></label><label>Base private archive endpoint<input type="password" autoComplete="off" spellCheck={false} value={baseArchive} onChange={e=>setBaseArchive(e.target.value)} disabled={busy}/></label></details><button disabled={busy||!p.record.destinationTx&&!/^0x[0-9a-f]{64}$/i.test(destinationHash.trim())} onClick={()=>void settle(p.record.id)}>Authenticate and reconcile destination</button>{p.transfer?.finalizedBlockHash&&<details open={p.intent.route.delivery==='manual'?true:undefined}><summary>{p.intent.route.delivery==='manual'?'Complete manual destination redemption':'Manual redemption if forwarding does not finish'}</summary><p>Only review if the original destination nonce is unused. If Circle forwards while a manual redemption is pending, the wallet transaction may revert and spend gas. Do not repeat the source transfer.</p>{eurcDirectRedemptionEnabled&&eurcSourceRouteEnabled(p.intent.route.source,p.intent.route.destination)&&<button disabled={busy} onClick={()=>void switchDestination(p.intent.route.destination)}>Switch wallet to {name(p.intent.route.destination)}</button>}<label>Maximum destination network fee (ETH)<input placeholder="Leave blank to calculate" inputMode="decimal" value={redemptionCap} onChange={e=>{setRedemptionCap(e.target.value);setRedemptionReview(undefined);}} disabled={busy}/></label><button disabled={busy} onClick={()=>void reviewRedemption(p.record.id)}>{redemptionCap?'Verify and review redemption':'Calculate destination gas and review'}</button>{redemptionReview?.id===p.record.id&&<><p>Estimated network fee incl. data fee: {money(redemptionReview.estimatedNetworkFeeWei)}</p>{p.intent.route.destination===6&&<label><input type="checkbox" checked={redemptionFeeAck} onChange={e=>setRedemptionFeeAck(e.target.checked)} disabled={busy}/> Base L1 data fee may change before inclusion.</label>}{eurcDirectRedemptionEnabled&&eurcSourceRouteEnabled(p.intent.route.source,p.intent.route.destination)?<button disabled={busy||p.intent.route.destination===6&&!redemptionFeeAck} onClick={()=>void submitRedemption()}>Confirm destination redemption in wallet</button>:<p>Read-only redemption review; signing not released.</p>}</>}</details>}</>}<p>Do not repeat an unresolved source action.</p></article>)}{wallet&&<div key={revision}><h4>Connected wallet EURC history</h4>{history.length===0?<p>No saved EURC transfers in this browser.</p>:history.map(r=><article key={r.id}><p>{r.amount??''} EURC · {r.state==='settled'?'Completed':r.state}</p>{r.sourceTx&&<p style={{overflowWrap:'anywhere'}}>Source: {r.sourceTx}</p>}{r.destinationTx&&<p style={{overflowWrap:'anywhere'}}>Destination: {r.destinationTx}</p>}</article>)}<button onClick={()=>{setRevision(v=>v+1);window.location.hash='eurc-recovery';}}>Open EURC recovery</button></div>}
 </section>;
}
