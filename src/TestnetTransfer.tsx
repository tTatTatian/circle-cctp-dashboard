import {useState,useRef} from 'react';
import type {EIP1193Provider} from 'viem';
import {connectBrowserWallet,quoteTestnet} from './protocol/walletQuote';
import {validateStablecoinAmount} from './protocol/bridgeKit';
import {executeTestnetUsdc} from './protocol/testnetExecution';
export function TestnetTransfer(){
 const active=useRef(false);
 const [status,setStatus]=useState('');
 const [amount,setAmount]=useState('1');
 const [review,setReview]=useState<{wallet:string;amount:string;fees:string;createdAt:number}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function prepare(){
 setBusy(true);setReview(null);setError('');
 try{
 if(validateStablecoinAmount(amount)>1000000n)throw new Error('Maximum 1 testnet USDC');
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw new Error('Open this dashboard in your wallet browser');
 setStatus('Connecting wallet adapter…');
 const {address,adapter}=await connectBrowserWallet(provider);
 setStatus('Requesting Circle SDK estimate…');
 const quote=await quoteTestnet({from:{adapter,chain:'Base_Sepolia'},to:{adapter,chain:'Ethereum_Sepolia',recipientAddress:address},amount,token:'USDC',config:{transferSpeed:'SLOW'}});
 if(!quote.gasFees?.length||quote.gasFees.some(g=>g.fees==null)||!Array.isArray(quote.fees)||quote.fees.some(f=>f.amount==null))throw new Error('Incomplete fee estimate');
 setStatus('Formatting fee estimate…');
 setReview({wallet:address,amount,createdAt:Date.now(),fees:JSON.stringify({protocolFees:quote.fees,networkGas:quote.gasFees},(_key,value)=>typeof value==='bigint'?value.toString():value,2)});
 }catch(e){setError(e instanceof Error?e.message:'Quote failed');}finally{setBusy(false);}
 }
 async function submit(){
 if(active.current||busy||!review)return;
 active.current=true;setBusy(true);setError('');setStatus('Waiting for wallet and testnet execution…');
 const approved=review;setReview(null);
 try{
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw new Error('Wallet unavailable');
 const result=await executeTestnetUsdc(provider,approved.amount,approved.wallet,approved);
 setStatus('SDK result: '+result.result.state+' · Transfer '+result.id+' · Independent settlement verification pending.');
 }catch(e){setError(e instanceof Error?e.message:'Transfer interrupted');setStatus('Inspect transfer history before attempting another transfer.');}
 finally{active.current=false;setBusy(false);}
 }
 return <section><h2>USDC testnet transfer review</h2><small>Diagnostic revision B2</small><p>Base Sepolia → Ethereum Sepolia · Standard · Maximum 1 testnet USDC</p><label>Amount<input inputMode="decimal" value={amount} disabled={busy} onChange={e=>{setAmount(e.target.value);setReview(null);setError('');}}/></label><button disabled={busy} onClick={prepare}>Connect wallet and review quote</button>{error&&<p role="alert">{error}</p>}{review&&<><p style={{overflowWrap:'anywhere'}}>Sender and recipient: {review.wallet}</p><p>Amount: {review.amount} testnet USDC</p><p>Application fee: 0%</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{review.fees}</pre><button disabled={busy} onClick={submit}>Bridge testnet USDC</button></>}<p role="status">{status}</p><p>Review alone does not submit a transaction. Bridge testnet USDC requests wallet approval. Testnet only.</p></section>;
}
