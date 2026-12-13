import {useState} from 'react';
import type {EIP1193Provider} from 'viem';
import {connectBrowserWallet,quoteTestnet} from './protocol/walletQuote';
import {validateStablecoinAmount} from './protocol/bridgeKit';
export function TestnetTransfer(){
 const [amount,setAmount]=useState('1');
 const [review,setReview]=useState<{wallet:string;amount:string;fees:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function prepare(){
 setBusy(true);setReview(null);setError('');
 try{
 if(validateStablecoinAmount(amount)>1000000n)throw new Error('Maximum 1 testnet USDC');
 const provider=(window as Window & {ethereum?:EIP1193Provider}).ethereum;
 if(!provider)throw new Error('Open this dashboard in your wallet browser');
 const {address,adapter}=await connectBrowserWallet(provider);
 const quote=await quoteTestnet({from:{adapter,chain:'Base_Sepolia'},to:{adapter,chain:'Ethereum_Sepolia',recipientAddress:address},amount,token:'USDC',config:{transferSpeed:'SLOW'}});
 if(!quote.gasFees?.length||quote.gasFees.some(g=>g.fees==null)||!Array.isArray(quote.fees)||quote.fees.some(f=>f.amount==null))throw new Error('Incomplete fee estimate');
 setReview({wallet:address,amount,fees:JSON.stringify({protocolFees:quote.fees,networkGas:quote.gasFees},null,2)});
 }catch(e){setError(e instanceof Error?e.message:'Quote failed');}finally{setBusy(false);}
 }
 return <section><h2>USDC testnet transfer review</h2><p>Base Sepolia → Ethereum Sepolia · Standard · Maximum 1 testnet USDC</p><label>Amount<input inputMode="decimal" value={amount} disabled={busy} onChange={e=>{setAmount(e.target.value);setReview(null);setError('');}}/></label><button disabled={busy} onClick={prepare}>Connect wallet and review quote</button>{error&&<p role="alert">{error}</p>}{review&&<><p style={{overflowWrap:'anywhere'}}>Sender and recipient: {review.wallet}</p><p>Amount: {review.amount} testnet USDC</p><p>Application fee: 0%</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{review.fees}</pre><button disabled>Transfer awaiting execution verification</button></>}<p>No transaction is submitted by this review.</p></section>;
}
