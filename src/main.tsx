import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
function App() {
 const [asset,setAsset]=useState<'USDC'|'EURC'>('USDC');
 return <main><header><small>NON-CUSTODIAL • DEVELOPMENT</small><h1>Circle CCTP Dashboard</h1><p>Native cross-chain stablecoin transfers</p></header><section><h2>New transfer</h2><label>Asset<select value={asset} onChange={e=>setAsset(e.target.value==='EURC'?'EURC':'USDC')}><option>USDC</option><option>EURC</option></select></label><p>{asset==='USDC'?'CCTP V2 preferred; V1 compatibility pending verification.':'Base ↔ Ethereum; native EURC route pending verification.'}</p><label>Amount<input type="text" inputMode="decimal" placeholder="0.00" /></label><button disabled>Transfers not enabled</button><p role="status">Network registry and wallet integration are not yet configured. No transactions can be submitted.</p></section><section><h2>Transfer history</h2><p>No transfers recorded.</p></section></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
