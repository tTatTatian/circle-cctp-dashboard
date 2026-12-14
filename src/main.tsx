import {FeeSummary} from './FeeSummary';
import {TestnetTransfer} from './TestnetTransfer';
import { TransferHistory } from './TransferHistory';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { usdcV2Domains, legacyOnlyDomains } from './protocol/registry';
import { selectRoute, type Asset } from './protocol/routing';
import './style.css';
import { connectBrowserWallet, quoteTestnet } from './protocol/walletQuote';
import type { EIP1193Provider } from 'viem';
function QuotePreview({raw,asset,amount}:{raw:string;asset:Asset;amount:string}){
 let data:Record<string,{unavailable?:string}>;
 try{data=JSON.parse(raw);}catch{return <p role="status">{raw||'Request a quote to see available fee estimates.'}</p>;}
 return <>{['standard','fast'].map(mode=>{const q=data[mode];return <div className="quote-card" key={mode}><div className="quote-caption">{mode==='standard'?'Standard':'Fast'} estimate · Testnet</div><div className="quote-amount">{amount} {asset}</div><div className="quote-route"><span>Base Sepolia</span><span>→</span><span>Ethereum Sepolia</span></div>{!q||q.unavailable?<p>{q?.unavailable??'Unavailable'}</p>:<FeeSummary raw={JSON.stringify(q)} speed={mode==='standard'?'Standard':'Fast'}/>}</div>})}</>;
}
function App() {
 const [quoteStatus,setQuoteStatus]=useState('');
 const [quoteAmount,setQuoteAmount]=useState('1');
 const [quoteBusy,setQuoteBusy]=useState(false);
 async function requestQuote(){setQuoteBusy(true);setQuoteStatus('Connecting wallet and estimating testnet fees…');try{const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;if(!provider)throw new Error('Open in an EVM wallet browser');const {adapter}=await connectBrowserWallet(provider);const params={from:{adapter,chain:'Base_Sepolia' as const},to:{adapter,chain:'Ethereum_Sepolia' as const},amount:quoteAmount,token:asset};const standard=await quoteTestnet({...params,config:{transferSpeed:'SLOW'}}).then(r=>({protocolFees:r.fees,networkGas:r.gasFees}),e=>({unavailable:e instanceof Error?e.message:'Estimate unavailable'}));const fast=await quoteTestnet({...params,config:{transferSpeed:'FAST'}}).then(r=>({protocolFees:r.fees,networkGas:r.gasFees}),e=>({unavailable:e instanceof Error?e.message:'Estimate unavailable'}));setQuoteStatus(JSON.stringify({standard,fast},(_key,value)=>typeof value==='bigint'?value.toString():value,2));}catch(e){setQuoteStatus(e instanceof Error?e.message:'Quote failed');}finally{setQuoteBusy(false);}}
 const [asset,setAsset]=useState<Asset>('USDC');
 const [source,setSource]=useState(6);
 const [destination,setDestination]=useState(0);
 const networks=asset==='EURC'?usdcV2Domains.filter(n=>[0,1,2,3,6,7,26].includes(n.domain)):[...usdcV2Domains,...legacyOnlyDomains];
 const route=selectRoute(asset,source,destination);
 const selector=(label:string,value:number,change:(v:number)=>void)=><label>{label}<select value={value} onChange={e=>change(Number(e.target.value))}>{networks.map(n=><option key={n.domain} value={n.domain}>{n.name}</option>)}</select></label>;
 return <main><header><small>NON-CUSTODIAL • DEVELOPMENT</small><h1>Circle CCTP Dashboard</h1><p>Native cross-chain stablecoin transfers</p></header><section><h2>New transfer</h2><p>Route discovery only · Mainnet execution disabled</p><label>Asset<select value={asset} disabled={quoteBusy} onChange={e=>{setAsset(e.target.value==='EURC'?'EURC':'USDC');setSource(6);setDestination(0);setQuoteStatus('')}}><option>USDC</option><option>EURC</option></select></label>{selector('Source network',source,setSource)}{selector('Destination network',destination,setDestination)}<p>Protocol: {route.protocol??'Unavailable'}</p><p role="status">{route.reason}</p><p>Fast transfer candidate: {asset==='EURC'?'Requires live CCTPx registry and fee quote':route.fast?'Yes — requires live quote':'Not listed in current capability snapshot'} • Forwarding candidate: {route.forwarding?'Yes':'No'}</p><label>Amount<input type="text" inputMode="decimal" placeholder="0.00" /></label><button disabled>Mainnet transfers not enabled</button></section><section><h2>Testnet fee preview</h2><p>Base Sepolia → Ethereum Sepolia • {asset}</p><dl><dt>Our application fee</dt><dd>0% — no added markup</dd><dt>Circle protocol and network fees</dt><dd>See SDK estimate below. Missing fees are unknown, not zero.</dd><dt>Forwarding</dt><dd>Not requested for this preview.</dd><dt>Total cost and amount received</dt><dd>Not yet independently calculated.</dd></dl><p>Testnet estimates only; actual mainnet charges may differ.</p><label>Testnet amount<input value={quoteAmount} onChange={e=>{setQuoteAmount(e.target.value);setQuoteStatus('')}} disabled={quoteBusy} inputMode="decimal" /></label><button disabled={quoteBusy} onClick={requestQuote}>Estimate testnet fees</button><h3>Standard and Fast SDK fee estimates</h3><p>EURC Fast includes a pre-finality fee when supported; the SDK may downgrade to Standard if allowance is insufficient. Protocol fees are denominated in their listed token. Network gas fees are human-readable amounts in each chain's native token, not wei. Null or missing estimates are unknown. Cheapest route is not yet automatically calculated.</p><QuotePreview raw={quoteStatus} asset={asset} amount={quoteAmount}/></section><TestnetTransfer/><TransferHistory/></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
