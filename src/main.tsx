import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { usdcV2Domains, legacyOnlyDomains } from './protocol/registry';
import { selectRoute, type Asset } from './protocol/routing';
import './style.css';
function App() {
 const [asset,setAsset]=useState<Asset>('USDC');
 const [source,setSource]=useState(6);
 const [destination,setDestination]=useState(0);
 const networks=asset==='EURC'?usdcV2Domains.filter(n=>n.domain===0||n.domain===6):[...usdcV2Domains,...legacyOnlyDomains];
 const route=selectRoute(asset,source,destination);
 const selector=(label:string,value:number,change:(v:number)=>void)=><label>{label}<select value={value} onChange={e=>change(Number(e.target.value))}>{networks.map(n=><option key={n.domain} value={n.domain}>{n.name}</option>)}</select></label>;
 return <main><header><small>NON-CUSTODIAL • DEVELOPMENT</small><h1>Circle CCTP Dashboard</h1><p>Native cross-chain stablecoin transfers</p></header><section><h2>New transfer</h2><label>Asset<select value={asset} onChange={e=>{setAsset(e.target.value==='EURC'?'EURC':'USDC');setSource(6);setDestination(0)}}><option>USDC</option><option>EURC</option></select></label>{selector('Source network',source,setSource)}{selector('Destination network',destination,setDestination)}<p>Protocol: {route.protocol??'Unavailable'}</p><p role="status">{route.reason}</p><p>Fast transfer candidate: {route.fast?'Yes':'No'} • Forwarding candidate: {route.forwarding?'Yes':'No'}</p><label>Amount<input type="text" inputMode="decimal" placeholder="0.00" /></label><button disabled>Transfers not enabled</button></section><section><h2>Transfer history</h2><p>No transfers recorded.</p></section></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
