import {BridgeKit} from '@circle-fin/bridge-kit';
import {getAddress,type EIP1193Provider} from 'viem';
import {switchToBaseSepolia} from './testnetProvider';
import {connectBrowserWallet,quoteTestnet} from './walletQuote';
import {validateStablecoinAmount} from './bridgeKit';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
export async function executeTestnetUsdc(provider:EIP1193Provider,amount:string,expectedWallet:string,review:{fees:string;createdAt:number}){
 const units=validateStablecoinAmount(amount);
 if(units>1000000n)throw new Error('Initial testnet limit is 1 USDC');
 return withRecoveryLock(async()=>{
 const journal=new TransferJournal(window.localStorage);
 if(journal.outstanding().length)throw new Error('Inspect outstanding transfer before starting another');
 const wrapped=await switchToBaseSepolia(provider);
 const {address,adapter}=await connectBrowserWallet(wrapped);
 if(getAddress(address)!==getAddress(expectedWallet))throw new Error('Wallet changed');
 const params={from:{adapter,chain:'Base_Sepolia' as const},to:{adapter,chain:'Ethereum_Sepolia' as const,recipientAddress:getAddress(address)},amount,token:'USDC' as const,config:{transferSpeed:'SLOW' as const}};
 const quote=await quoteTestnet(params);
 if(!quote.gasFees?.length||quote.gasFees.some(g=>g.fees==null)||!Array.isArray(quote.fees)||quote.fees.some(f=>f.amount==null))throw new Error('Incomplete fee estimate');
 if(!Number.isSafeInteger(review.createdAt)||Date.now()<review.createdAt||Date.now()-review.createdAt>120000)throw new Error('Quote expired; review again');
 if(JSON.stringify({protocolFees:quote.fees,networkGas:quote.gasFees},(_key,value)=>typeof value==='bigint'?value.toString():value,2)!==review.fees)throw new Error('Fees changed; review a fresh quote');
 const accounts=await wrapped.request({method:'eth_accounts'});
 if(!accounts[0]||getAddress(accounts[0])!==getAddress(expectedWallet)||Number(await wrapped.request({method:'eth_chainId'}))!==84532)throw new Error('Wallet or source network changed');
 const id=crypto.randomUUID();
 journal.create(id);journal.advance(id,'quoted');journal.advance(id,'authorized');journal.advance(id,'submitted');
 const kit=new BridgeKit();
 kit.on('burn',p=>{if(p.values.txHash)journal.recordHash(id,'sourceTx',p.values.txHash);});
 kit.on('mint',p=>{if(p.values.txHash)journal.recordHash(id,'destinationTx',p.values.txHash);});
 try{
 const result=await kit.bridge(params);
 window.localStorage.setItem('circle-testnet-result:'+id,JSON.stringify(result,(_key,value)=>typeof value==='bigint'?value.toString():value));
 journal.advance(id,'recovery-required');
 return {id,result};
 }catch(error){journal.advance(id,'recovery-required');throw error;}
 });
}
// Not wired to UI. Requires displayed quote and explicit user confirmation before invocation.
// Even successful SDK results require independent settlement inspection.
