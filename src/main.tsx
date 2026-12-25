import {conventionalUsdcRoute,probeConventionalRoute} from './protocol/conventionalCctp';
import {ConventionalTransfer} from './ConventionalTransfer';
import {inspectMainnetV2Route} from './protocol/mainnetV2Preflight';
import {rolloutStage} from './protocol/executionCapabilities';
import {quoteCrossEcosystemUsdc,type PublicKeyProvider} from './protocol/solanaWallet';
import {mergeUsdcFeePreview} from './protocol/usdcQuoteFallback';
import {discoverUsdcProtocolFees} from './protocol/usdcFeeDiscovery';
import {validateStablecoinAmount} from './protocol/bridgeKit';
import {EurcRecovery} from './EurcRecovery';
import {EurcDirectReview} from './EurcDirectReview';
import {eurcSourceRouteEnabled} from './protocol/eurcSourceExecution';
import {evmSdkChains} from './protocol/evmRoute';
import {discoverSpeedQuotes} from './protocol/speedQuotes';
import {FeeSummary} from './FeeSummary';
import {TestnetTransfer} from './TestnetTransfer';
import { TransferHistory } from './TransferHistory';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { usdcV2Domains, legacyOnlyDomains } from './protocol/registry';
import { selectRoute, cctpxCandidateDomains, type Asset } from './protocol/routing';
import './style.css';
import {quoteOnlyProvider} from './protocol/quoteOnlyProvider';
import { connectBrowserWallet } from './protocol/walletQuote';
import type {BridgeParams} from '@circle-fin/bridge-kit';
import type { EIP1193Provider } from 'viem';
function QuotePreview({raw,asset,amount,from,to,environment}:{raw:string;asset:Asset;amount:string;from:string;to:string;environment:string}){
 let data:Record<string,{unavailable?:string;minimumFeeBps?:number;protocolOnly?:boolean;sdkUnavailable?:string}>;
 try{data=JSON.parse(raw);}catch{return <p role="status">{raw||'Request a quote to see available fee estimates.'}</p>;}
 return <>{['standard','fast'].map(mode=>{const q=data[mode];return <div className="quote-card" key={mode}><div className="quote-caption">{mode==='standard'?'Standard':'Fast'} estimate · {environment}</div><div className="quote-amount">{amount} {asset}</div><div className="quote-route"><span>{from}</span><span>→</span><span>{to}</span></div>{!q||q.unavailable?<p>{q?.unavailable??'Unavailable'}</p>:<>{q.protocolOnly&&typeof q.minimumFeeBps==='number'?<dl className="quote-fees"><dt>Circle minimum protocol fee rate</dt><dd>{q.minimumFeeBps} bps ({Number((q.minimumFeeBps/100).toFixed(8))}%)</dd><dt>Network gas</dt><dd>Unavailable — wallet/chain adapter needed</dd>{q.sdkUnavailable&&<><dt>SDK estimate</dt><dd>{q.sdkUnavailable}</dd></>}<dt>Total cost</dt><dd>Unavailable</dd></dl>:<FeeSummary raw={JSON.stringify(q)} speed={mode==='standard'?'Standard':'Fast'} source={from} destination={to}/>}</>}</div>})}</>;
}
function App() {
 const [environment,setEnvironment]=useState<'mainnet'|'testnet'>('testnet');
 const [quoteStatus,setQuoteStatus]=useState('');
 const [quoteAmount,setQuoteAmount]=useState('1');
 const [quoteBusy,setQuoteBusy]=useState(false);
 const [crossRecipient,setCrossRecipient]=useState('');
 async function requestQuote(){setQuoteBusy(true);setQuoteStatus('Requesting Circle fee estimates…');try{validateStablecoinAmount(quoteAmount);const wallets=window as Window & {ethereum?:EIP1193Provider;solana?:PublicKeyProvider;phantom?:{solana?:PublicKeyProvider}};const provider=wallets.ethereum;
 if(crossPreview){
  let estimates:Awaited<ReturnType<typeof quoteCrossEcosystemUsdc>>;
  try{estimates=await quoteCrossEcosystemUsdc({source,destination,recipient:crossRecipient.trim(),amount:quoteAmount,evm:provider,solana:wallets.phantom?.solana??wallets.solana});}
  catch(e){const unavailable=e instanceof Error?e.message:'Wallet estimate unavailable';estimates={standard:{unavailable},fast:{unavailable}};}
  let preview:unknown=estimates;
  if('unavailable' in estimates.standard||'unavailable' in estimates.fast){try{preview=mergeUsdcFeePreview(estimates,await discoverUsdcProtocolFees(source,destination));}catch{/* Preserve SDK error. */}}
  setQuoteStatus(JSON.stringify(preview,(_key,value)=>typeof value==='bigint'?value.toString():value,2));return;
 }
 if(environment==='mainnet'&&asset==='USDC'&&route.protocol==='CCTP_V2'&&(!provider||!evmSdkChains[source]||!evmSdkChains[destination])){const fees=await discoverUsdcProtocolFees(source,destination);setQuoteStatus(JSON.stringify({standard:{...fees.standard,protocolOnly:true},fast:{...fees.fast,protocolOnly:true}}));return;}
 if(environment==='mainnet'&&route.protocol==='CCTP_V1')throw new Error('Legacy Noble route requires verified V1 adapter; no V2 fee fallback');
 if(!provider)throw new Error('Open in an EVM wallet browser');const {adapter}=await connectBrowserWallet(quoteOnlyProvider(provider));const chains=evmSdkChains;const from=environment==='testnet'?'Base_Sepolia':chains[source];const to=environment==='testnet'?'Ethereum_Sepolia':chains[destination];if(!from||!to||from===to||environment==='mainnet'&&!route.protocol)throw new Error('Selected route has no configured EVM SDK adapter');const params:BridgeParams={from:{adapter,chain:from as BridgeParams['from']['chain']},to:{adapter,chain:to as BridgeParams['to']['chain']},amount:quoteAmount,token:asset};const estimates=await discoverSpeedQuotes(params,environment==='testnet'||asset==='EURC'||route.fast);let preview:unknown=estimates;if(environment==='mainnet'&&asset==='USDC'&&route.protocol==='CCTP_V2'&&('unavailable' in estimates.standard||'unavailable' in estimates.fast)){try{preview=mergeUsdcFeePreview(estimates,await discoverUsdcProtocolFees(source,destination));}catch{/* Preserve SDK failure without inventing fees. */}}setQuoteStatus(JSON.stringify(preview,(_key,value)=>typeof value==='bigint'?value.toString():value,2));}catch(e){setQuoteStatus(e instanceof Error?e.message:'Quote failed');}finally{setQuoteBusy(false);}}
 const [mainnetAmount,setMainnetAmount]=useState('1');
 const [preflight,setPreflight]=useState('');
 const [preflightBusy,setPreflightBusy]=useState(false);
 async function inspectMainnet(){setPreflightBusy(true);setPreflight('Checking both chains with independent public RPCs…');try{const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;const accounts=provider?await quoteOnlyProvider(provider).request({method:'eth_accounts'}):[];const report=conventional?await probeConventionalRoute(source,destination):await inspectMainnetV2Route(source,destination,validateStablecoinAmount(mainnetAmount),accounts[0]);setPreflight(JSON.stringify(report,(_,v)=>typeof v==='bigint'?v.toString():v,2));}catch(e){setPreflight('Read-only preflight blocked: '+(e instanceof Error?e.message.split('\n')[0]:String(e)));}finally{setPreflightBusy(false);}}
 const [asset,setAsset]=useState<Asset>('USDC');
 const [source,setSource]=useState(6);
 const [destination,setDestination]=useState(0);
 const networks=asset==='EURC'?usdcV2Domains.filter(n=>cctpxCandidateDomains.some(d=>d===n.domain)):[...usdcV2Domains,...legacyOnlyDomains];
 const route=selectRoute(asset,source,destination);
 const conventional=conventionalUsdcRoute({asset,source,destination,protocol:'CCTP_V2',speed:'SLOW'});
 const crossPreview=environment==='mainnet'&&asset==='USDC'&&route.protocol==='CCTP_V2'&&route.forwarding&&((source===5&&!!evmSdkChains[destination])||(destination===5&&!!evmSdkChains[source]));
 const selector=(label:string,value:number,change:(v:number)=>void)=><label>{label}<select disabled={quoteBusy||preflightBusy} value={value} onChange={e=>{change(Number(e.target.value));setCrossRecipient('');setQuoteStatus('');setPreflight('');}}>{networks.map(n=><option key={n.domain} value={n.domain}>{n.name}</option>)}</select></label>;
 return <main><header><small>NON-CUSTODIAL • CCTP</small><h1>Circle CCTP Dashboard</h1><p>Native cross-chain stablecoin transfers</p></header><section><h2>New transfer</h2><p>USDC Base ↔ Ethereum · Conventional mainnet. EURC availability is shown per selected route.</p><label>Asset<select value={asset} disabled={quoteBusy||preflightBusy} onChange={e=>{setAsset(e.target.value==='EURC'?'EURC':'USDC');setSource(6);setDestination(0);setQuoteStatus('');setPreflight('')}}><option>USDC</option><option>EURC</option></select></label>{selector('Source network',source,setSource)}{selector('Destination network',destination,setDestination)}<p>Protocol: {route.protocol??'Unavailable'}</p><p role="status">{conventional?'Conventional USDC CCTP V2 · wallet confirmation and live security checks required':asset==='EURC'&&eurcSourceRouteEnabled(source,destination)?'EURC CCTPx mainnet pilot · explicit wallet confirmation and independent verification required':route.reason}</p><p>Fast transfer candidate: {asset==='EURC'?'Requires live CCTPx registry and fee quote':route.fast?'Yes — requires live quote':'Not listed in current capability snapshot'} • Forwarding candidate: {route.forwarding?'Yes':'No'}</p><label>Amount<input type="text" inputMode="decimal" placeholder="0.00" value={mainnetAmount} disabled={preflightBusy} onChange={e=>{setMainnetAmount(e.target.value);setPreflight('');}} /></label>{route.protocol&&<p>{conventional?'Conventional policy: Standard and Fast together':asset==='EURC'&&eurcSourceRouteEnabled(source,destination)?'EURC mainnet: Standard and Fast, subject to Circle and wallet limits':('Strict release stage: '+(rolloutStage({asset,source,destination,protocol:route.protocol,speed:'SLOW'})??'Unavailable'))}</p>}{asset==='USDC'&&route.protocol==='CCTP_V2'&&evmSdkChains[source]&&evmSdkChains[destination]&&<button disabled={preflightBusy} onClick={inspectMainnet}>{preflightBusy?'Checking public RPCs…':'Verify mainnet route (read-only)'}</button>}{preflight&&(preflight.startsWith('{')?<details className="quote-details"><summary>Mainnet preflight observations — not execution authorization</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preflight}</pre></details>:<p role="status">{preflight}</p>)}{asset==='EURC'&&<EurcDirectReview source={source} destination={destination} amount={mainnetAmount}/>}<ConventionalTransfer source={source} destination={destination} asset={asset} amount={mainnetAmount} setAmount={setMainnetAmount}/></section><section><h2>Network fee preview · B19</h2><label>Environment<select disabled={quoteBusy} value={environment} onChange={e=>{setEnvironment(e.target.value==='mainnet'?'mainnet':'testnet');setQuoteStatus('');}}><option value="testnet">Testnet</option><option value="mainnet">Mainnet selected route</option></select></label><p>{environment==='testnet'?'Base Sepolia → Ethereum Sepolia':networks.find(n=>n.domain===source)?.name+' → '+networks.find(n=>n.domain===destination)?.name} • {asset}</p><dl><dt>Our application fee</dt><dd>0% — no added markup</dd><dt>Circle protocol and network fees</dt><dd>See Circle estimate below. Missing fees are unknown, not zero.</dd><dt>Forwarding</dt><dd>{crossPreview?'Requested for cross-ecosystem preview; full forwarding fee requires a wallet estimate.':'Not requested for this preview.'}</dd><dt>Total cost and amount received</dt><dd>Not yet independently calculated.</dd></dl><p>Read-only fee estimates; use the separate transfer review above to submit a mainnet transaction.</p><label>Quote amount<input value={quoteAmount} onChange={e=>{setQuoteAmount(e.target.value);setQuoteStatus('')}} disabled={quoteBusy} inputMode="decimal" /></label>{crossPreview&&<label>Destination wallet address<input value={crossRecipient} disabled={quoteBusy} onChange={e=>{setCrossRecipient(e.target.value);setQuoteStatus('');}} placeholder={destination===5?'Solana address':'0x…'}/></label>}<button disabled={quoteBusy} onClick={requestQuote}>Estimate selected route fees</button><h3>Standard and Fast fee estimates</h3><p>EURC Fast includes a pre-finality fee when supported; the SDK may downgrade to Standard if allowance is insufficient. Protocol fees are denominated in their listed token. Network gas fees are human-readable amounts in each chain's native token, not wei. Null or missing estimates are unknown. Cheapest route is not yet automatically calculated.</p><QuotePreview raw={quoteStatus} asset={asset} amount={quoteAmount} environment={environment} from={environment==='testnet'?'Base Sepolia':networks.find(n=>n.domain===source)?.name??'Unknown'} to={environment==='testnet'?'Ethereum Sepolia':networks.find(n=>n.domain===destination)?.name??'Unknown'}/></section><TestnetTransfer/><TransferHistory/><section id="eurc-recovery"><EurcRecovery/></section></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
