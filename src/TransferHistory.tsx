import {hasBurnReservation,recoverReservedTestnetBurn} from './protocol/testnetBurnRecovery';
import {hasTestnetMintAttempt} from './protocol/testnetMintAttempt';
import {inspectRecordedMainnetUsdc,authorizeRecordedMainnetInspection} from './protocol/mainnetUsdcHistory';
import {baseSepolia} from 'viem/chains';
import {withRecoveryLock} from './protocol/recoveryLock';
import {reconcileTestnetMint} from './protocol/testnetReconciliation';
import {recoverTestnetMint} from './protocol/testnetMintRecovery';
import type {EIP1193Provider} from 'viem';
import {createPublicClient,http,fallback,parseAbi,type Hex} from 'viem';
import {sepolia} from 'viem/chains';
import {lookupTestnetAttestation} from './protocol/attestation';
import {useEffect,useState,useRef} from 'react';
import {TransferJournal} from './protocol/journal';
import {readUnifiedHistory,type HistoryRecord} from './protocol/history';
function LegacyCancellation({id}:{id:string}){
 const [status,setStatus]=useState('');
 async function reconcile(){try{await withRecoveryLock(async()=>{const j=new TransferJournal(window.localStorage);const record=j.outstanding().find(r=>r.id===id);if(!record||record.sourceTx||record.destinationTx||record.state!=='recovery-required')throw new Error('Record changed');const client=createPublicClient({chain:baseSepolia,transport:http('https://base-sepolia-rpc.publicnode.com')});const address='0x4408302aFaCd5A3A01Fd7D2B1a1632fAA7ea1576';if(await client.getChainId()!==84532)throw new Error('Wrong chain');const [latest,pending,finalized]=await Promise.all([client.getTransactionCount({address,blockTag:'latest'}),client.getTransactionCount({address,blockTag:'pending'}),client.getTransactionCount({address,blockTag:'finalized'})]);if(latest!==2||pending!==2||finalized!==2)throw new Error('Unexpected wallet nonce; manual inspection required');j.advance(id,'cancelled');setStatus('Cancelled');});}catch(e){setStatus(e instanceof Error?e.message:'Reconciliation failed');}}
 useEffect(()=>{void reconcile();},[id]);
 return <div><p role="status">{status||'Checking cancelled attempt automatically…'}</p>{status&&status!=='Cancelled'&&<button onClick={reconcile}>Recheck cancellation</button>}</div>;
}
function RecoveryStatus({hash,id,destinationTx,refreshVersion}:{hash:string;id:string;destinationTx?:string;refreshVersion:number}){
 const [busy,setBusy]=useState(false);
 const [recovery,setRecovery]=useState('');
 const [mintLocked,setMintLocked]=useState(()=>hasTestnetMintAttempt(window.localStorage,id));
 async function complete(){if(busy)return;setBusy(true);try{const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;if(!provider)throw new Error('Open in wallet browser');await recoverTestnetMint(provider,id,setRecovery);}catch(e){setRecovery(e instanceof Error?e.message:'Recovery failed');}finally{setMintLocked(hasTestnetMintAttempt(window.localStorage,id));setBusy(false);}}
 async function inspectRevert(side:'sourceTx'|'destinationTx'){if(busy)return;setBusy(true);try{const result=await new TransferJournal(window.localStorage).reconcileFinalizedTestnetRevert(id,side);setRecovery(result.state==='failed'?'Finalized failed burn — new transfer unlocked':'Finalized failed mint archived — mint-only retry available after inspection');refreshRequest.current();}catch(e){setRecovery(e instanceof Error?e.message.split('\n')[0]:'Revert proof unavailable');}finally{setMintLocked(hasTestnetMintAttempt(window.localStorage,id));setBusy(false);}}
 const [status,setStatus]=useState('Checking Circle attestation…');
 const [nonceStatus,setNonceStatus]=useState('Destination inspection pending');
 const refreshRequest=useRef<()=>void>(()=>{});
 useEffect(()=>{let stopped=false;let timer:number;let controller:AbortController;let running=false;let queued=false;
 async function check(){if(stopped)return;if(running){queued=true;return;}running=true;setMintLocked(hasTestnetMintAttempt(window.localStorage,id));window.clearTimeout(timer);controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),15000);
 try{const response=await lookupTestnetAttestation(6,hash,controller.signal) as {messages:{status?:string;attestation?:string;message?:string}[]};
 if(!stopped)setStatus(response.messages.length===0?'Awaiting Circle message':response.messages.length!==1?'Multiple messages; manual inspection required':response.messages[0].status==='complete'&&/^0x[0-9a-fA-F]+$/.test(response.messages[0].attestation??'')?'Attestation available — destination settlement not verified':'Circle status: '+(response.messages[0].status??'Unknown'));
 try{
 const m=response.messages[0]?.message;
 if(response.messages.length===1&&response.messages[0].status==='complete'&&m&&/^0x[0-9a-fA-F]+$/.test(m)&&m.length>=754&&Number(BigInt('0x'+m.slice(10,18)))===6&&Number(BigInt('0x'+m.slice(18,26)))===0){
 const client=createPublicClient({chain:sepolia,transport:fallback(['https://ethereum-sepolia-rpc.publicnode.com','https://sepolia.drpc.org'].map(url=>http(url,{timeout:8000,retryCount:0})),{retryCount:0})});
 const nonce=('0x'+m.slice(26,90)) as Hex;
 const transmitter='0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275';
 if(await client.getChainId()!==11155111||!(await client.getCode({address:transmitter})))throw new Error('Destination RPC unavailable');
 const used=await client.readContract({address:transmitter,abi:parseAbi(['function usedNonces(bytes32) view returns (uint256)']),functionName:'usedNonces',args:[nonce]});
 if(used===1n){if(!stopped)setNonceStatus(old=>old.startsWith('Completed')||old.startsWith('Mint verified')?old:'Destination mint detected — verifying receipt');const result=await reconcileTestnetMint(id);if(!stopped)setNonceStatus(result);}else if(!stopped)setNonceStatus(used===1n?'Destination nonce consumed — receipt verification required':used===0n?'Destination nonce unused — mint recovery required':'Unexpected nonce state');
 }else if(!stopped){setNonceStatus('Checking source finality…');const source=createPublicClient({chain:baseSepolia,transport:http('https://base-sepolia-rpc.publicnode.com',{timeout:8000,retryCount:0})});const receipt=await source.getTransactionReceipt({hash:hash as Hex});const finalized=await source.getBlock({blockTag:'finalized'});if(!stopped)setNonceStatus(receipt.status!=='success'?'Source transaction reverted — inspection required':finalized.number>=receipt.blockNumber?'Source finalized — awaiting Circle attestation':'Source finality: '+finalized.number+' / required '+receipt.blockNumber);}
 }catch(e){if(!stopped){const message=e instanceof Error?e.message.split('\n')[0]:String(e);if(message==='Another tab is handling a transfer')setNonceStatus(old=>old.startsWith('Completed')||old.includes('waiting for finality')?old:'Transfer inspection busy — automatically retrying');else setNonceStatus('Destination inspection failed: '+message);}}
 }catch(e){if(!stopped){setStatus('Circle lookup failed: '+(e instanceof Error?e.message.split('\n')[0]:String(e)));setNonceStatus('Awaiting fresh Circle response');}}
 finally{window.clearTimeout(timeout);running=false;if(!stopped){const delay=queued?0:15000;queued=false;timer=window.setTimeout(check,delay);}}}
 refreshRequest.current=()=>{void check();};void check();return()=>{stopped=true;refreshRequest.current=()=>{};window.clearTimeout(timer);controller?.abort();};
 },[hash,id]);
 useEffect(()=>{if(refreshVersion>0)refreshRequest.current();},[refreshVersion]);
 return <div><p role="status">{nonceStatus.startsWith('Completed')?'Circle attestation and destination delivery verified':status}</p><p>{nonceStatus}</p>{nonceStatus.startsWith('Destination nonce unused')&&!destinationTx&&!mintLocked&&<button disabled={busy} onClick={complete}>{busy?'Completing transfer…':'Complete transfer — mint only'}</button>}{hasBurnReservation(window.localStorage,id)&&!destinationTx&&!mintLocked&&!status.includes('Attestation available')&&<button disabled={busy} onClick={()=>void inspectRevert('sourceTx')}>Verify finalized failed burn</button>}{hasBurnReservation(window.localStorage,id)&&destinationTx&&<button disabled={busy} onClick={()=>void inspectRevert('destinationTx')}>Inspect finalized failed mint</button>}{mintLocked&&!destinationTx&&<p role="status">A previous mint request is unresolved. Read-only inspection continues; no replacement mint is permitted.</p>}<p role="status" style={{overflowWrap:'anywhere'}}>{recovery}</p><a target="_blank" rel="noreferrer" href={'https://iris-api-sandbox.circle.com/v2/messages/6?transactionHash='+hash}>View Circle attestation</a><p>Destination mint and settlement require independent verification. No new burn will be submitted.</p></div>;
}
function MissingBurnStatus({id,refreshVersion}:{id:string;refreshVersion:number}){
 const [status,setStatus]=useState('Searching finalized source blocks…');
 const [candidate,setCandidate]=useState('');
 const [busy,setBusy]=useState(false);
 const running=useRef(false);
 async function inspect(hash?:string){
  if(running.current)return;running.current=true;setBusy(true);
  try{setStatus(await recoverReservedTestnetBurn(id,hash));}
  catch(e){setStatus(e instanceof Error?e.message.split('\n')[0]:'Read-only source recovery unavailable');}
  finally{running.current=false;setBusy(false);}
 }
 useEffect(()=>{const run=()=>{if(document.visibilityState==='visible')void inspect();};run();const timer=window.setInterval(run,30000);return()=>window.clearInterval(timer);},[id,refreshVersion]);
 return <div><p role="status">{status}</p><button disabled={busy} onClick={()=>void inspect()}>{busy?'Inspecting original burn…':'Search original burn'}</button><label>Existing Base Sepolia transaction hash (optional)<input value={candidate} onChange={e=>setCandidate(e.target.value)} placeholder="0x…" disabled={busy}/></label><button disabled={busy||!/^0x[0-9a-fA-F]{64}$/.test(candidate.trim())} onClick={()=>void inspect(candidate.trim())}>Verify existing hash</button><small>Read-only recovery. No new burn is submitted and missing evidence never unlocks the transfer.</small></div>;
}
function MainnetUsdcStatus({id}:{id:string}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const running=useRef(false);
 async function inspect(signed=false){
 if(running.current)return;running.current=true;setBusy(true);
 try{
 let authorization:Awaited<ReturnType<typeof authorizeRecordedMainnetInspection>>|undefined;
 if(signed){
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Open in the original wallet browser');
 setStatus('Review the inspection-only message in your wallet. No transaction or spending approval.');
 authorization=await authorizeRecordedMainnetInspection(id,provider);
 }
 setStatus(await inspectRecordedMainnetUsdc(id,authorization));
 }catch(e){setStatus('Read-only inspection: '+(e instanceof Error?e.message.split('\n')[0]:String(e)));}
 finally{running.current=false;setBusy(false);}
 }
 return <div><button disabled={busy} onClick={()=>void inspect()}>{busy?'Inspecting…':'Inspect USDC evidence'}</button><button disabled={busy} onClick={()=>void inspect(true)}>Sign and inspect original transfer</button><small>Optional wallet signature for inspection only. No gas, new burn or mint submission.</small>{status&&<p role="status">{status}</p>}</div>;
}
export function TransferHistory(){
 const [refreshVersion,setRefreshVersion]=useState(0);
 const [lastRefresh,setLastRefresh]=useState('');
 const [records,setRecords]=useState<HistoryRecord[]>([]);
 const [assetFilter,setAssetFilter]=useState('all');
 const [stateFilter,setStateFilter]=useState('all');
 const visible=records.filter(r=>(assetFilter==='all'||r.asset===assetFilter)&&(stateFilter==='all'||(stateFilter==='pending'?['authorized','submitted','recovery-required','delivered'].includes(r.state):r.state==='settled')));
 const [error,setError]=useState('');
 function refresh(){const result=readUnifiedHistory(window.localStorage);setRecords(result.records);setError(result.errors.join(' '));}
 useEffect(()=>{refresh();const timer=window.setInterval(refresh,2000);window.addEventListener('storage',refresh);window.addEventListener('focus',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('storage',refresh);window.removeEventListener('focus',refresh);};},[]);
 return <section><h2>Transfer history</h2><p>Testnet and mainnet records · EURC recovery diagnostics are shown below.</p><label>Token<select value={assetFilter} onChange={e=>setAssetFilter(e.target.value)}><option value="all">All tokens</option><option value="USDC">USDC</option><option value="EURC">EURC</option><option value="Unknown">Unknown</option></select></label><label>Transfer status<select value={stateFilter} onChange={e=>setStateFilter(e.target.value)}><option value="all">All transfers</option><option value="pending">Pending or recovery required</option><option value="settled">Verified settlement</option></select></label><button onClick={()=>{refresh();window.dispatchEvent(new Event('circle-history-refresh'));setRefreshVersion(v=>v+1);setLastRefresh(new Date().toLocaleTimeString());}}>Refresh history</button>{lastRefresh&&<p role="status">Live refresh requested at {lastRefresh}</p>}{error&&<p role="alert">{error}</p>}{visible.length===0?<p>No matching transfers recorded.</p>:visible.map(record=><article className="quote-card" key={record.environment+":"+record.id}><div className="quote-caption">{record.asset} · {record.environment}{record.protocol?" · "+record.protocol:""}</div><h3>{record.adapter==='conventional'&&record.state==='submitted'?'Pending redemption':record.state==='settled'?'Finalized':record.state==='failed'?'Failed — finalized burn revert':record.state==='delivered'?(record.environment==='mainnet'?'Delivered — settlement pending':'Completed'):record.state}</h3>{record.adapter==='conventional'&&<p>{record.amount} USDC · {record.source===6?'Base':'Ethereum'} → {record.destination===6?'Base':'Ethereum'} · {record.speed==='FAST'?'Fast':'Standard'}</p>}{record.adapter==='eurc-evidence'&&<div><p>{record.amount} EURC · {record.source===6?'Base':'Ethereum'} → {record.destination===6?'Base':'Ethereum'} · {record.speed==='FAST'?'Fast':'Standard'}</p><p role="status">{record.importedSettlementEvidence?'Cached authenticated settlement evidence — reverify before relying on final status.':record.destinationTx?'Destination message matched — settlement verification required.':'Original source recorded — destination recovery required.'}</p><small>Imported evidence only. No new burn or retry authorized.</small></div>}<details className="quote-details"><summary>Transaction details</summary><p style={{overflowWrap:"anywhere"}}>{record.id}</p>{record.sourceTx&&<p style={{overflowWrap:'anywhere'}}>Source transaction: {record.environment==='testnet'?<a href={'https://sepolia.basescan.org/tx/'+record.sourceTx} target="_blank" rel="noreferrer">{record.sourceTx}</a>:record.sourceTx}</p>}{record.destinationTx&&<p style={{overflowWrap:'anywhere'}}>Destination transaction: {record.environment==='testnet'?<a href={'https://sepolia.etherscan.io/tx/'+record.destinationTx} target="_blank" rel="noreferrer">{record.destinationTx}</a>:record.destinationTx}</p>}{record.revertedMints?.map(e=><p key={e.hash} style={{overflowWrap:'anywhere'}}>Finalized reverted mint: <a href={'https://sepolia.etherscan.io/tx/'+e.hash} target="_blank" rel="noreferrer">{e.hash}</a> (block {e.blockNumber})</p>)}{record.sourceRevert&&<p>Finalized source failure: block {record.sourceRevert.blockNumber}. No burn succeeded in this transaction.</p>}</details>{['authorized','submitted','recovery-required','delivered'].includes(record.state)&&<div><p>{record.adapter==='conventional'?'Use the mainnet recovery panel to resume or inspect this transfer. Do not repeat the burn.':record.state==='delivered'?'Delivered — monitoring finality.':'Recovery inspection required. Do not submit another burn.'}</p>{record.environment==='testnet'&&record.id==='f311bd5e-489c-475f-843d-a312e01b93cd'&&!record.sourceTx&&!record.destinationTx&&<LegacyCancellation id={record.id}/>}{record.environment==='testnet'&&!record.sourceTx&&!record.destinationTx&&hasBurnReservation(window.localStorage,record.id)&&<MissingBurnStatus id={record.id} refreshVersion={refreshVersion}/>}{record.adapter!=='conventional'&&record.environment==='mainnet'&&record.asset==='USDC'&&record.protocol==='CCTP_V2'&&record.sourceTx&&<MainnetUsdcStatus id={record.id}/>}{record.environment==='testnet'&&record.sourceTx&&/^0x[0-9a-fA-F]{64}$/.test(record.sourceTx)&&<RecoveryStatus hash={record.sourceTx} id={record.id} destinationTx={record.destinationTx} refreshVersion={refreshVersion}/>}</div>}</article>)}<small>Local records are not independent settlement proof. Automatic retry is disabled.</small></section>;
}
