import {quoteOnlyProvider} from './protocol/quoteOnlyProvider';
import {FeeSummary} from './FeeSummary';
import {useState,useRef,useEffect} from 'react';
import type {EIP1193Provider} from 'viem';
import {connectBrowserWallet,quoteTestnet} from './protocol/walletQuote';
import {validateStablecoinAmount} from './protocol/bridgeKit';
import {executeTestnetUsdc} from './protocol/testnetExecution';
export function TestnetTransfer(){
 const active=useRef(false);
 const [status,setStatus]=useState('');
 const [hashes,setHashes]=useState<{hash:string;chain:number}[]>([]);
 const [connected,setConnected]=useState('');
 const [speed,setSpeed]=useState<'FAST'|'SLOW'>('SLOW');
 const [amount,setAmount]=useState('1');
 const [review,setReview]=useState<{wallet:string;amount:string;fees:string;createdAt:number;speed:'FAST'|'SLOW'}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;if(!provider)return;let alive=true;async function sync(){try{const accounts=await provider!.request({method:'eth_accounts'});if(alive)setConnected(old=>{const next=accounts[0]??'';return old.toLowerCase()===next.toLowerCase()?old:next;});}catch{if(alive)setConnected('');}}void sync();const timer=window.setInterval(sync,2000);window.addEventListener('focus',sync);return()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',sync);};},[]);
 useEffect(()=>{setReview(null);},[connected]);
 async function connect(){
 setBusy(true);setError('');setReview(null);try{const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;if(!provider)throw new Error('Open this dashboard in your wallet browser');const {address}=await connectBrowserWallet(quoteOnlyProvider(provider));setConnected(address);setStatus('Wallet connected');}catch(e){setConnected('');setError(e instanceof Error?e.message:'Connection failed');}finally{setBusy(false);}
 }
 async function prepare(){
 setBusy(true);setReview(null);setError('');
 try{
 validateStablecoinAmount(amount);
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw new Error('Open this dashboard in your wallet browser');
 setStatus('Connecting wallet adapter…');
 const {address,adapter}=await connectBrowserWallet(quoteOnlyProvider(provider));
 if(!connected||address.toLowerCase()!==connected.toLowerCase()){setConnected('');throw new Error('Wallet changed — reconnect before reviewing');}
 setStatus('Requesting Circle SDK estimate…');
 const quote=await quoteTestnet({from:{adapter,chain:'Base_Sepolia'},to:{adapter,chain:'Ethereum_Sepolia',recipientAddress:address},amount,token:'USDC',config:{transferSpeed:speed}});
 if(!quote.gasFees?.length||quote.gasFees.some(g=>g.fees==null)||!Array.isArray(quote.fees)||quote.fees.some(f=>f.amount==null))throw new Error('Incomplete fee estimate');
 setStatus('');
 setReview({wallet:address,amount,speed,createdAt:Date.now(),fees:JSON.stringify({protocolFees:quote.fees,networkGas:quote.gasFees},(_key,value)=>typeof value==='bigint'?value.toString():value,2)});
 }catch(e){setError(e instanceof Error?e.message:'Quote failed');}finally{setBusy(false);}
 }
 async function submit(){
 if(active.current||busy||!review)return;
 setHashes([]);active.current=true;setBusy(true);setError('');setStatus('Waiting for wallet and testnet execution…');
 const approved=review;setReview(null);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw new Error('Wallet unavailable');
 const result=await executeTestnetUsdc(provider,approved.amount,approved.wallet,approved,(message,hash,chain)=>{setStatus(message);if(hash&&chain)setHashes(old=>old.some(x=>x.hash===hash)?old:[...old,{hash,chain}]);});
 setStatus('SDK result: '+result.result.state+' · Transfer '+result.id+' · Independent settlement verification pending.');
 }catch(e){setError(e instanceof Error?e.message:'Transfer interrupted');setStatus('Inspect transfer history before attempting another transfer.');}
 finally{active.current=false;setBusy(false);}
 }
 return <section><h2>USDC testnet transfer review</h2><small>Revision B18 — Fast Transfer</small><p>Base Sepolia → Ethereum Sepolia</p><label>Transfer speed<select value={speed} disabled={busy} onChange={e=>{setSpeed(e.target.value==='FAST'?'FAST':'SLOW');setReview(null);setError('');}}><option value="SLOW">Standard — full source finality</option><option value="FAST">Fast — earlier attestation, applicable fee</option></select></label><label>Amount<input inputMode="decimal" value={amount} disabled={busy} onChange={e=>{setAmount(e.target.value);setReview(null);setError('');}}/></label><button disabled={busy||!!connected} onClick={connect}>{connected?"Connected":"Connect wallet"}</button>{connected&&<p style={{overflowWrap:"anywhere"}}>Connected: {connected}</p>}<button disabled={busy||!connected} onClick={prepare}>Review quote</button>{error&&<p role="alert">{error}</p>}{review&&<div className="quote-card"><div className="quote-caption">Testnet transfer quote · {review.speed==='FAST'?'Fast':'Standard'}</div><div className="quote-amount">{review.amount} USDC</div><div className="quote-route"><span>Base Sepolia</span><span aria-hidden="true">→</span><span>Ethereum Sepolia</span></div><FeeSummary raw={review.fees}/><button className="quote-bridge" disabled={busy} onClick={submit}>Bridge testnet USDC</button><details className="quote-wallet"><summary>Sender and recipient</summary><p>{review.wallet}</p></details><small>Estimates may change before execution.</small></div>}<p role="status">{status}</p>{hashes.map(({hash,chain})=><p key={hash} style={{overflowWrap:"anywhere"}}><a target="_blank" rel="noreferrer" href={(chain===84532?"https://sepolia.basescan.org/tx/":"https://sepolia.etherscan.io/tx/")+hash}>{chain===84532?"Base Sepolia":"Ethereum Sepolia"} transaction: {hash}</a></p>)}<p>Review alone does not submit a transaction. Bridge testnet USDC requests wallet approval. Testnet only.</p></section>;
}
