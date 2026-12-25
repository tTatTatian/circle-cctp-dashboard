import {getEurcDirectForwardStatus} from './protocol/eurcDirectForwardStatus';
import {simulateImportedEurcRedemption} from './protocol/cctpxRedemptionSimulation';
import {lookupCctpxAttestation} from './protocol/cctpxAttestationLookup';
import {inspectCctpxForwardEvidence} from './protocol/cctpxForwardEvidence';
import {verifyAuthenticatedEurcSettlement} from './protocol/cctpxAuthenticatedSettlement';
import {recoverInterruptedDestination} from './protocol/cctpxInterruptedDestination';
import {inspectAndPollCctpx} from './protocol/cctpxVerifiedPoll';
import {destinationReceiptClients} from './protocol/cctpxDestinationRpc';
import {useState,useEffect,useRef,useCallback} from 'react';
import {getAddress,parseAbi,formatUnits,type EIP1193Provider,type Hex} from 'viem';
import {independentRead} from './protocol/conventionalRpc';
import {scanEurcDiscovery} from './protocol/eurcDiscoveryScanner';
import {requireAgreement,currentWallet} from './protocol/conventionalCctp';
import {decodeCctpxDirectTransfer} from './protocol/cctpxDecoder';
import {inspectCctpxSourceForReconciliation,requireMatchingSource} from './protocol/cctpxVerifiedSource';
import {documentedUsdcNetwork} from './protocol/usdcEvmNetworks';
import {fetchMainnetEurcRegistry} from './protocol/cctpxRegistry';
import {TransferJournal} from './protocol/journal';
import {inspectEurcRecovery} from './protocol/cctpxRecovery';
import {inspectJournalEurcEvidence} from './protocol/cctpxRecoveryEvidence';
export function EurcRecovery(){
 const [status,setStatus]=useState('');
 const [hints,setHints]=useState<{domain:number;hash:Hex}[]>([]);
 const [searching,setSearching]=useState(false);
 const [scanRunning,setScanRunning]=useState(false);
 const [scanProgress,setScanProgress]=useState<Record<number,{done:number;total:number}>>({});
 const scanController=useRef<AbortController|null>(null);
 const hintWallet=useRef<string|null>(null);
 function mergeHints(wallet:string,added:{domain:number;hash:Hex}[]){
  const normalized=wallet.toLowerCase(),same=hintWallet.current===normalized;
  hintWallet.current=normalized;
  setHints(old=>[...new Map([...(same?old:[]),...added].map(h=>[h.domain+':'+h.hash.toLowerCase(),h])).values()]);
 }
 useEffect(()=>()=>scanController.current?.abort(),[]);
 useEffect(()=>{
 let disposed=false;
 const restore=async()=>{
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)return;
 const wallet=(await currentWallet(provider)).toLowerCase();
 const prefix='circle-eurc-verified-source-v1:'+wallet+':';
 const recovered:{domain:number;hash:Hex}[]=[];
 for(let i=0;i<localStorage.length;i++){
 const key=localStorage.key(i);if(!key?.startsWith(prefix))continue;
 const [domainText,hash]=key.slice(prefix.length).split(':');
 const domain=Number(domainText);
 if([0,6].includes(domain)&&/^0x[0-9a-f]{64}$/.test(hash))recovered.push({domain,hash:hash as Hex});
 }
 if(!disposed&&(await currentWallet(provider)).toLowerCase()===wallet)mergeHints(wallet,recovered);
 }catch{/* no connected wallet or unavailable storage */}
 };
 void restore();window.addEventListener('focus',restore);window.addEventListener('circle-history-refresh',restore);
 return()=>{disposed=true;window.removeEventListener('focus',restore);window.removeEventListener('circle-history-refresh',restore);};
 },[]);

 const [searchStatus,setSearchStatus]=useState('');
 const [destinationHash,setDestinationHash]=useState('');
 const [sourceHash,setSourceHash]=useState('');
 const [sourceDomain,setSourceDomain]=useState(6);
 async function restoreSourceHint(){
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Wallet unavailable');
 const wallet=await currentWallet(provider);
 const hash=sourceHash.trim().toLowerCase() as Hex;
 if(!/^0x[0-9a-f]{64}$/.test(hash))throw Error('Invalid source hash');
 mergeHints(wallet,[{domain:sourceDomain,hash}]);
 await verifyHint(sourceDomain,hash);
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Source restoration unavailable');}
 }

 async function simulateRedemption(domain:number,hash:Hex){
 if(searching)return;setSearching(true);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Wallet unavailable');
 const wallet=getAddress(await currentWallet(provider));
 const key='circle-eurc-verified-source-v1:'+wallet.toLowerCase()+':'+domain+':'+hash.toLowerCase();
 const raw=localStorage.getItem(key),saved=JSON.parse(raw??'null');
 if(saved?.version!==1||saved.sourceTx?.toLowerCase()!==hash.toLowerCase()||saved.intent?.wallet!==wallet||saved.intent?.recipient!==wallet||saved.intent?.source!==domain)throw Error('Verify original transfer first');
 const result=await simulateImportedEurcRedemption(saved.intent,hash);
 if(result.sourceBlock!==saved.blockHash||localStorage.getItem(key)!==raw||getAddress(await currentWallet(provider))!==wallet)throw Error('Source evidence or wallet changed');
 setSearchStatus('Both destination RPC simulations succeeded. No signing or redemption authorized; token delivery remains unverified.');
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Simulation unavailable');}finally{setSearching(false);}
 }
 async function inspectImportedRedemption(domain:number,hash:Hex){
 if(searching)return;setSearching(true);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Wallet unavailable');
 const wallet=getAddress(await currentWallet(provider));
 const key='circle-eurc-verified-source-v1:'+wallet.toLowerCase()+':'+domain+':'+hash.toLowerCase();
 const raw=localStorage.getItem(key),saved=JSON.parse(raw??'null');
 if(saved?.version!==1||saved.sourceTx!==hash||saved.intent?.wallet!==wallet||saved.intent?.recipient!==wallet||saved.intent?.source!==domain||![0,6].includes(domain)||saved.intent.destination!==(domain===6?0:6)||!['FAST','SLOW'].includes(saved.speed))throw Error('Verify original transfer first');
 const attested=await lookupCctpxAttestation(domain,hash);
 if(!attested){setSearchStatus('Awaiting official Circle attestation. Do not repeat burn.');return;}
 const source=destinationReceiptClients(domain),dest=destinationReceiptClients(saved.intent.destination);
 if(source.clients.length!==2||dest.clients.length!==2)throw Error('Independent RPC peers required');
 const observations=await Promise.all(source.clients.map((c,i)=>inspectCctpxForwardEvidence(c,dest.clients[i],{intent:saved.intent,sourceTx:hash,message:attested.message,attestation:attested.attestation})));
 const evidence=requireAgreement(observations.map(o=>({blockHash:o.original.blockHash,messageHash:o.original.messageHash,nonce:o.attestation.nonce,decision:o.decision,fast:o.original.nativeFeePolicy?.preFinalityRequested})));
 if(evidence.fast!==(saved.speed==='FAST')||evidence.blockHash!==saved.blockHash||evidence.messageHash!==saved.messageHash||localStorage.getItem(key)!==raw||await currentWallet(provider)!==wallet)throw Error('Original evidence changed or disagrees');
 setSearchStatus(evidence.decision==='inspect-delivery'?'Destination nonce consumed — find and authenticate existing delivery.':'Attestation and unused destination nonce verified — redemption candidate. Original SDK authorization required; no transaction submitted.');
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Redemption inspection unavailable');}finally{setSearching(false);}
 }
 async function reconcileReservedRedemption(domain:number,hash:Hex){
 if(searching)return;setSearching(true);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Wallet unavailable');
 const wallet=getAddress(await currentWallet(provider));
 const key='circle-eurc-verified-source-v1:'+wallet.toLowerCase()+':'+domain+':'+hash.toLowerCase();
 const raw=localStorage.getItem(key),saved=JSON.parse(raw??'null');
 if(saved?.version!==1||saved.sourceTx?.toLowerCase()!==hash.toLowerCase()||saved.intent?.wallet!==wallet||saved.intent?.recipient!==wallet||saved.intent?.source!==domain)throw Error('Verify original transfer first');
 const candidates=new Set<Hex>();
 for(let i=0;i<localStorage.length;i++){
 const k=localStorage.key(i);if(!k?.startsWith('circle-eurc-redemption-v1:'))continue;
 try{const e=JSON.parse(localStorage.getItem(k)??'null');
 if(e?.version===1&&e.wallet===wallet&&e.domain===saved.intent.destination&&e.sourceTx?.toLowerCase()===hash.toLowerCase()&&/^0x[0-9a-f]{64}$/i.test(e.nonce)&&k==='circle-eurc-redemption-v1:'+e.domain+':'+e.nonce.toLowerCase()&&/^0x[0-9a-f]{64}$/i.test(e.destinationTx))candidates.add(e.destinationTx.toLowerCase() as Hex);
 }catch{/* malformed reservation is not evidence */}
 }
 if(candidates.size!==1)throw Error('No unique recorded destination hash; use destination discovery or manual recovery');
 const candidate=[...candidates][0];
 const verified=await recoverInterruptedDestination(saved.intent,hash,candidate,saved.speed);
 const proof=await verifyAuthenticatedEurcSettlement({id:key,state:'recovery-required',sourceTx:hash,destinationTx:verified},JSON.stringify({route:{asset:'EURC',protocol:'CCTPX',source:domain,destination:saved.intent.destination,speed:saved.speed},review:saved.intent}));
 if(localStorage.getItem(key)!==raw||getAddress(await currentWallet(provider))!==wallet)throw Error('Recovery evidence or wallet changed');
 localStorage.setItem(key,JSON.stringify({...saved,destinationTx:verified,destinationObservedAt:Date.now(),settlementEvidence:proof,settlementVerifiedAt:Date.now(),recoveryAuthorized:false}));
 window.dispatchEvent(new Event('circle-history-refresh'));
 setSearchStatus('Recorded redemption independently reconciled; authenticated settlement evidence saved.');
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Reconciliation unavailable');}finally{setSearching(false);}
 }
 async function authenticateImported(domain:number,hash:Hex){
 if(searching)return;setSearching(true);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Wallet unavailable');
 const wallet=getAddress(await currentWallet(provider));
 const key='circle-eurc-verified-source-v1:'+wallet.toLowerCase()+':'+domain+':'+hash.toLowerCase();
 const raw=localStorage.getItem(key),saved=JSON.parse(raw??'null');
 if(saved?.version!==1||saved.intent?.wallet!==wallet||saved.intent?.recipient!==wallet||saved.intent?.source!==domain||saved.sourceTx!==hash||!saved.destinationTx)throw Error('Verify both original transactions first');
 // Evidence-only input, not an original signed review or execution authorization.
 const proof=await verifyAuthenticatedEurcSettlement({id:key,state:'recovery-required',sourceTx:hash,destinationTx:saved.destinationTx},JSON.stringify({route:{asset:'EURC',protocol:'CCTPX',source:domain,destination:saved.intent.destination,speed:saved.speed},review:saved.intent}));
 if(localStorage.getItem(key)!==raw||await currentWallet(provider)!==wallet)throw Error('Evidence or wallet changed');
 localStorage.setItem(key,JSON.stringify({...saved,settlementEvidence:proof,settlementVerifiedAt:Date.now(),recoveryAuthorized:false}));
 window.dispatchEvent(new Event('circle-history-refresh'));
 setSearchStatus('Authenticated settlement evidence recorded. No wallet transaction submitted.');
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Settlement verification unavailable');}finally{setSearching(false);}
 }
 async function discoverDestination(domain:number,hash:Hex){
 if(searching)return;setSearching(true);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Wallet unavailable');
 const wallet=getAddress(await currentWallet(provider));
 const key='circle-eurc-verified-source-v1:'+wallet.toLowerCase()+':'+domain+':'+hash.toLowerCase();
 const raw=localStorage.getItem(key),saved=JSON.parse(raw??'null');
 if(saved?.version!==1||saved.intent?.wallet!==wallet||saved.intent?.recipient!==wallet||saved.intent?.source!==domain||saved.sourceTx!==hash||!['FAST','SLOW'].includes(saved.speed))throw Error('Verify original transfer first');
 const dest=domain===6?0:6;
 if(saved.intent.destination!==dest)throw Error('Unexpected destination');
 const registry=await fetchMainnetEurcRegistry(domain,dest);
 const token=registry.deployments.find(d=>d.domainId===dest);
 if(!token)throw Error('Destination token unavailable');
 const heads=await independentRead(dest,'EURC destination head',c=>c.getBlockNumber());
 const end=heads.reduce((a,b)=>a<b?a:b),start=end>1999n?end-1999n:0n;
 const event=parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)'])[0];
 const candidates=requireAgreement(await independentRead(dest,'EURC destination candidates',async c=>{
 const logs=await c.getLogs({address:getAddress(token.tokenAddress),event,args:{to:wallet},fromBlock:start,toBlock:end,strict:true});
 return [...new Set(logs.flatMap(l=>l.transactionHash?[l.transactionHash]:[]))].sort();
 }));
 if(candidates.length>20)throw Error('Too many destination candidates; enter existing destination hash manually');
 const matched:Hex[]=[];
 for(const candidate of candidates){
 try{matched.push(await recoverInterruptedDestination(saved.intent,hash,candidate,saved.speed));}catch{/* Candidate not independently proven. */}
 }
 if(localStorage.getItem(key)!==raw||await currentWallet(provider)!==wallet)throw Error('Evidence or wallet changed');
 if(matched.length!==1)throw Error('No unique verified destination in recent 2,000 blocks; older or unresolved delivery may exist');
 localStorage.setItem(key,JSON.stringify({...saved,...(saved.destinationTx===matched[0]?{}:{settlementEvidence:undefined,settlementVerifiedAt:undefined}),destinationTx:matched[0],destinationObservedAt:Date.now(),recoveryAuthorized:false}));
 window.dispatchEvent(new Event('circle-history-refresh'));
 setSearchStatus('Destination message discovered and independently matched. Final settlement verification remains required.');
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Destination discovery unavailable');}finally{setSearching(false);}
 }
 async function verifyDestination(domain:number,hash:Hex){
 if(searching)return;setSearching(true);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Wallet unavailable');
 const wallet=getAddress(await currentWallet(provider));
 const key='circle-eurc-verified-source-v1:'+wallet.toLowerCase()+':'+domain+':'+hash.toLowerCase();
 const raw=localStorage.getItem(key),saved=JSON.parse(raw??'null');
 if(saved?.version!==1||saved.intent?.wallet!==wallet||saved.intent?.recipient!==wallet||saved.intent?.source!==domain||saved.sourceTx!==hash||!['FAST','SLOW'].includes(saved.speed))throw Error('Verify original transfer first');
 const candidate=destinationHash.trim().toLowerCase();
 if(!/^0x[0-9a-f]{64}$/.test(candidate))throw Error('Enter a valid destination transaction hash');
 const verified=await recoverInterruptedDestination(saved.intent,hash,candidate as Hex,saved.speed);
 if(localStorage.getItem(key)!==raw||await currentWallet(provider)!==wallet)throw Error('Evidence or wallet changed');
 localStorage.setItem(key,JSON.stringify({...saved,...(saved.destinationTx===verified?{}:{settlementEvidence:undefined,settlementVerifiedAt:undefined}),destinationTx:verified,destinationObservedAt:Date.now(),recoveryAuthorized:false}));
 window.dispatchEvent(new Event('circle-history-refresh'));
 setSearchStatus('Destination message independently matched. Final settlement verification remains required.');
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Destination verification unavailable');}finally{setSearching(false);}
 }
 async function verifyHint(domain:number,hash:Hex){
 if(searching)return;setSearching(true);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Wallet unavailable');
 const wallet=getAddress(await currentWallet(provider));
 const registry=await fetchMainnetEurcRegistry(domain,domain===6?0:6);
 const observations=await independentRead(domain,'EURC original intent',async c=>{
 const tx=await c.getTransaction({hash});
 const decoded=decodeCctpxDirectTransfer(tx,'mainnet',domain);
 if(decoded.sender!==wallet||decoded.recipient!==wallet||decoded.destination!==(domain===6?0:6)||![1000,2000].includes(decoded.minFinalityThreshold))throw Error('Unsupported original wallet, recipient or route');
 const intent={wallet,recipient:decoded.recipient,amount:formatUnits(decoded.amount,6),source:domain,destination:decoded.destination};
 const speed=decoded.minFinalityThreshold===1000?'FAST' as const:'SLOW' as const;
 const proof=await inspectCctpxSourceForReconciliation(c,{hash,chainId:documentedUsdcNetwork(domain).chainId,intent,registry,speed});
 return {...proof,intent,speed};
 });
 const proof=requireMatchingSource(observations);
 requireAgreement(observations.map(o=>({intent:o.intent,speed:o.speed})));
 if(await currentWallet(provider)!==wallet)throw Error('Wallet changed');
 const cacheKey='circle-eurc-verified-source-v1:'+wallet.toLowerCase()+':'+domain+':'+hash.toLowerCase();
 let previous:any=null;try{previous=JSON.parse(localStorage.getItem(cacheKey)??'null');}catch{/* malformed cache is not evidence */}
 const same=previous?.version===1&&previous.sourceTx===hash&&previous.blockHash===proof.blockHash&&previous.messageHash===proof.messageHash&&previous.sourceCallHash===proof.sourceCallHash&&previous.speed===proof.speed&&JSON.stringify(previous.intent)===JSON.stringify(proof.intent);
 localStorage.setItem(cacheKey,JSON.stringify({...(same?previous:{}),version:1,sourceTx:hash,blockHash:proof.blockHash,messageHash:proof.messageHash,sourceCallHash:proof.sourceCallHash,intent:proof.intent,speed:proof.speed,verifiedAt:Date.now(),recoveryAuthorized:false}));
 window.dispatchEvent(new Event('circle-history-refresh'));
 setSearchStatus('Verified original EURC source: '+proof.intent.amount+' EURC · '+proof.speed+' · domain '+domain+' → '+proof.intent.destination+'. Destination settlement and recovery authorization remain pending.');
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Source verification unavailable');}finally{setSearching(false);}
 }
 async function discover(){
 if(searching||scanController.current)return;
 const controller=new AbortController();scanController.current=controller;
 setSearching(true);setScanRunning(true);setScanProgress({});setSearchStatus('Checking EURC registry and independent RPC heads…');
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw Error('Open in wallet browser');
 const wallet=getAddress(await currentWallet(provider));
 mergeHints(wallet,[]);
 const registry=await fetchMainnetEurcRegistry(6,0);
 const event=parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)'])[0];
 const scans=await Promise.all(registry.deployments.map(async d=>{
  const domain=d.domainId,token=getAddress(d.tokenAddress);
  const result=await scanEurcDiscovery({
   storage:{getItem:key=>window.localStorage.getItem(key),setItem:(key,value)=>window.localStorage.setItem(key,value)},cacheKey:'circle-eurc-discovery-v1:'+wallet.toLowerCase()+':'+domain+':'+token.toLowerCase(),
   signal:controller.signal,
   readHead:async()=>{const heads=await independentRead(domain,'EURC discovery head',c=>c.getBlockNumber());return heads.reduce((a,b)=>a<b?a:b);},
   readRange:async(from,to)=>requireAgreement(await independentRead(domain,'EURC outgoing transfer candidates',async c=>{
    const hashes:Hex[]=[];
    async function query(lo:bigint,hi:bigint):Promise<void>{
     if(controller.signal.aborted)throw Error('Scan cancelled');
     try{const logs=await c.getLogs({address:token,event,args:{from:wallet},fromBlock:lo,toBlock:hi,strict:true});
      hashes.push(...logs.flatMap(l=>l.transactionHash?[l.transactionHash]:[]));
     }catch(e){
      if(/\b429\b|rate.limit|too many requests/i.test(String(e))||hi-lo<25n||!/range|limit|too many|429|413|response size/i.test(String(e)))throw e;
      const mid=(lo+hi)/2n;await query(lo,mid);await query(mid+1n,hi);
     }
    }
    await query(from,to);return [...new Set(hashes)].sort();
   },30000)),
   onProgress:(done,total)=>{if(!controller.signal.aborted)setScanProgress(p=>({...p,[domain]:{done,total}}));}
  });
  return {domain,...result};
 }));
 if(await currentWallet(provider)!==wallet)throw Error('Wallet changed');
 mergeHints(wallet,scans.flatMap(r=>r.hashes.map(hash=>({domain:r.domain,hash}))));
 const failures=scans.filter(r=>r.incomplete);
 const labels=(d:number)=>d===6?'Base':'Ethereum';
 setSearchStatus(failures.length?'Partial scan — RPC-corroborated candidate hashes retained. '+failures.map(r=>labels(r.domain)+': '+('reason' in r?r.reason:'Incomplete')).join(' • '):'Scan complete for recent blocks. Outgoing token transfers are unverified bridge candidates, not proof of a burn.');
 }catch(e){setSearchStatus(e instanceof Error?e.message:'Discovery unavailable');}
 finally{scanController.current=null;setScanRunning(false);setSearching(false);}
 }
 const [results,setResults]=useState<{id:string;state:string;sourceTx?:string;destinationTx?:string;candidate?:boolean;authenticated?:boolean;settlementCandidate?:boolean;destinationReceiptObserved?:boolean;checks?:{label:string;matched:boolean}[];detail:unknown}[]>([]);
 const [busy,setBusy]=useState(false);
 const [settling,setSettling]=useState<string|null>(null);
 async function settle(id:string){
 if(running.current||settling)return;
 setSettling(id);running.current=true;
 try{await new TransferJournal(window.localStorage,'mainnet').settleAuthenticatedEurc(id);setStatus('RPC-corroborated local EURC settlement recorded. No transaction was submitted.');setResults(old=>old.filter(r=>r.id!==id));}
 catch(e){setStatus(e instanceof Error?e.message:'Settlement verification unavailable');}
 finally{running.current=false;setSettling(null);}
 }
 async function poll(id:string){
 if(running.current||settling)return;
 setSettling(id);running.current=true;
 try{
  const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
  if(!provider)throw Error('Open in the original wallet browser');
  const saved=JSON.parse(localStorage.getItem('circle-mainnet-intent:'+id)??'null');
  if(saved?.adapter==='eurc-direct-v1'){
   const record=new TransferJournal(localStorage,'mainnet').list().find(r=>r.id===id);
   if(!record?.sourceTx||getAddress(await currentWallet(provider))!==getAddress(saved.review.wallet))throw Error('Original connected EURC source required');
   const observed=await getEurcDirectForwardStatus(saved.route.source,record.sourceTx as Hex);
   setStatus('Circle attestation: '+observed.attestation+'; forwarding: '+observed.forwardState+(observed.destinationCandidate?'; unverified destination candidate '+observed.destinationCandidate:'')+'. Use direct EURC review to authenticate settlement. No transaction submitted.');return;
  }
  const source=destinationReceiptClients(saved.route.source).clients[0],destination=destinationReceiptClients(saved.route.destination).clients[0];
  const result=await inspectAndPollCctpx(source,destination,provider,id);
  setStatus(result.decision==='polled'?'Forward-only SDK recovery returned. Inspect updated evidence; no new burn authorized.':result.decision==='await-attestation'?'Awaiting Circle attestation.':'Destination nonce consumed — inspect existing delivery.');
 }catch(e){setStatus(e instanceof Error?e.message:'Forward recovery unavailable');}
 finally{running.current=false;setSettling(null);}
 }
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
 const results:{id:string;state:string;sourceTx?:string;destinationTx?:string;candidate?:boolean;authenticated?:boolean;settlementCandidate?:boolean;destinationReceiptObserved?:boolean;checks?:{label:string;matched:boolean}[];detail:unknown}[]=[];
 for(const record of records){
 try{
 const inspection=await inspectEurcRecovery(record.id,provider);
 let evidence:unknown=null;
 let candidate=false;
 let authenticated=false;
 let settlementCandidate=false;
 let checks:{label:string;matched:boolean}[]=[];
 if(record.sourceTx||inspection.recoveredSourceTx){
 try{const observed=await inspectJournalEurcEvidence(record.id);evidence=observed;candidate=observed.consolidatedCandidate;authenticated=observed.authenticatedCandidate;settlementCandidate=observed.settlementPolicy.candidate;checks=[{label:'Source intent',matched:observed.intentMatched},{label:'Token registry',matched:observed.registryMatched},{label:'Destination message candidate',matched:observed.destinationMessage.status==='candidate'},{label:'Historical attestation candidate',matched:observed.historicalAttestation.status==='candidate'},{label:'Finalized token delivery candidate',matched:observed.tokenDelivery.status==='candidate'},{label:'Authenticated historical evidence candidate',matched:authenticated},{label:'Journal-bound settlement candidate',matched:settlementCandidate},{label:'Settlement authorized',matched:observed.settlementPolicy.settlementAuthorized}];}
 catch(e){evidence={status:'inspection-required',reason:e instanceof Error?e.message:String(e)};}
 }
 results.push({id:record.id,state:record.state,sourceTx:record.sourceTx??inspection.recoveredSourceTx,destinationTx:record.destinationTx??inspection.recoveredDestinationTx,candidate,authenticated,settlementCandidate,destinationReceiptObserved:inspection.destinationReceipt.status==='observed',checks,detail:{inspection,evidence}});
 }catch(e){results.push({id:record.id,state:record.state,sourceTx:record.sourceTx,destinationTx:record.destinationTx,detail:{status:'inspection-required',reason:e instanceof Error?e.message:String(e)}});}
 }
 setResults(results);setStatus(results.length?'Read-only inspection completed.':'No recoverable EURC transfers on this device.');
 }catch(e){setResults([]);setStatus(e instanceof Error?e.message:'Recovery inspection failed');}finally{running.current=false;setBusy(false);if(queued.current){queued.current=false;void inspect();}}
 },[]);
 useEffect(()=>{void inspect();const refresh=()=>{if(document.visibilityState==='visible')void inspect();};const timer=window.setInterval(()=>{if(!running.current)refresh();},120000);window.addEventListener('focus',refresh);window.addEventListener('circle-history-refresh',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('circle-history-refresh',refresh);};},[inspect]);
 return <div><h3>EURC recovery</h3><button disabled={searching} onClick={()=>void discover()}>{searching?'Scanning EURC…':'Find recent EURC outgoing transactions'}</button>{scanRunning&&<button onClick={()=>scanController.current?.abort()}>Cancel EURC scan</button>}{Object.entries(scanProgress).map(([domain,p])=><p role="status" key={domain}>{domain==='6'?'Base':'Ethereum'}: {p.done.toLocaleString()} / {p.total.toLocaleString()} blocks checked <progress value={p.done} max={p.total}/></p>)}{searchStatus&&<p role="status">{searchStatus}</p>}<label>Original EURC source network<select value={sourceDomain} onChange={e=>setSourceDomain(Number(e.target.value))}><option value={6}>Base</option><option value={0}>Ethereum</option></select></label><label>Original EURC burn hash<input value={sourceHash} onChange={e=>setSourceHash(e.target.value)} placeholder="0x…"/></label><button disabled={searching||!/^0x[0-9a-f]{64}$/i.test(sourceHash.trim())} onClick={()=>void restoreSourceHint()}>Restore original EURC transfer</button><label>Existing EURC destination transaction hash<input value={destinationHash} onChange={e=>setDestinationHash(e.target.value)} placeholder="0x…"/></label>{hints.map(h=><p key={h.domain+':'+h.hash}><a target="_blank" rel="noreferrer" href={(h.domain===6?'https://basescan.org/tx/':'https://etherscan.io/tx/')+h.hash}>{h.domain===6?'Base':'Ethereum'} · {h.hash.slice(0,14)}…</a> — unverified candidate <button disabled={searching} onClick={()=>void verifyHint(h.domain,h.hash)}>Verify original transfer</button> <button disabled={searching||!/^0x[0-9a-f]{64}$/i.test(destinationHash.trim())} onClick={()=>void verifyDestination(h.domain,h.hash)}>Verify destination message</button> <button disabled={searching} onClick={()=>void discoverDestination(h.domain,h.hash)}>Find destination transaction</button> <button disabled={searching} onClick={()=>void authenticateImported(h.domain,h.hash)}>Authenticate settlement</button> <button disabled={searching} onClick={()=>void reconcileReservedRedemption(h.domain,h.hash)}>Reconcile recorded redemption</button> <button disabled={searching} onClick={()=>void inspectImportedRedemption(h.domain,h.hash)}>Check redemption readiness</button> <button disabled={searching} onClick={()=>void simulateRedemption(h.domain,h.hash)}>Simulate EURC redemption (read-only)</button></p>)}<p>Automatically inspect existing transfers and wallet batches while the dashboard is visible. Verified source transaction hashes may be recovered into local history. No new transfer is submitted. Forward polling requires fresh trusted on-chain verification and an explicit button press.</p><button disabled={busy||settling!==null} onClick={inspect}>{busy?'Inspecting…':'Inspect EURC recovery'}</button>{status&&<p role="status">{status}</p>}{results.map(record=><article className="quote-card" key={record.id}><div className="quote-caption">EURC · Mainnet recovery history</div><h4>{record.state}</h4><p style={{overflowWrap:'anywhere'}}>{record.id}</p>{record.sourceTx&&<p style={{overflowWrap:'anywhere'}}>Source transaction: {record.sourceTx}</p>}{record.destinationTx&&<p style={{overflowWrap:'anywhere'}}>Destination transaction: {record.destinationTx}</p>}<p role="status">{record.settlementCandidate?'Journal-bound settlement candidate matched — final authorization pending.':record.authenticated?'Authenticated evidence matched — final settlement authorization pending.':record.candidate?'Delivery evidence matched — settlement verification pending.':record.destinationReceiptObserved?'Finalized destination receipt observed — settlement verification still required.':'Recovery evidence incomplete or unresolved.'}</p>{record.checks&&<ul>{record.checks.map(check=><li key={check.label}>{check.label}: {check.matched?'Matched':'Pending or unresolved'}</li>)}</ul>}<details><summary>Read-only recovery evidence</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(record.detail,(_key,value)=>typeof value==='bigint'?value.toString():value,2)}</pre></details>{record.sourceTx&&!record.destinationTx&&<button disabled={busy||settling!==null} onClick={()=>void poll(record.id)}>Resume verified forward polling (no wallet signing)</button>}{record.sourceTx&&record.destinationTx&&<button disabled={busy||settling!==null} onClick={()=>void settle(record.id)}>{settling===record.id?'Verifying independent evidence…':'Verify and reconcile local settlement'}</button>}<p>No retry or new transfer is authorized by this inspection.</p></article>)}</div>;
}
