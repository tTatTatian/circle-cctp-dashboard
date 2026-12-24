import {BridgeKit} from '@circle-fin/bridge-kit';
import {getAddress,type EIP1193Provider} from 'viem';
import {switchToBaseSepolia} from './testnetProvider';
import {connectBrowserWallet,quoteTestnet} from './walletQuote';
import {validateStablecoinAmount} from './bridgeKit';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
import {createTestnetSubmissionBoundary} from './testnetSubmissionBoundary';
import {reserveTestnetMintAttempt} from './testnetMintAttempt';
import {lookupTestnetAttestation} from './attestation';
import {reserveBurnRequest} from './testnetBurnRecovery';
import type {Hex} from 'viem';
export async function executeTestnetUsdc(provider:EIP1193Provider,amount:string,expectedWallet:string,review:{fees:string;createdAt:number;speed:'FAST'|'SLOW'},onProgress:(message:string,hash?:string,chain?:number)=>void=()=>{}){
 const units=validateStablecoinAmount(amount);
 if(units<=0n)throw new Error('Amount must be positive');
 return withRecoveryLock(async()=>{
 const journal=new TransferJournal(window.localStorage);
 if(journal.outstanding().length)throw new Error('Inspect outstanding transfer before starting another');
 onProgress('Checking wallet and source network…');
 const id=crypto.randomUUID();
 const wrapped=await switchToBaseSepolia(provider);
 const boundary=createTestnetSubmissionBoundary(wrapped,{wallet:expectedWallet,amount:units,speed:review.speed},{
   reserveBurn:(tx,nonce)=>reserveBurnRequest(window.localStorage,id,tx,nonce),
   attestation:async hash=>{
    const data=await lookupTestnetAttestation(6,hash,AbortSignal.timeout(15000)) as {messages:{status:string;message:Hex;attestation:Hex}[]};
    if(data.messages.length!==1||data.messages[0].status!=='complete')throw Error('Fresh Circle attestation unavailable');
    return data.messages[0];
   },
   reserveMint:nonce=>reserveTestnetMintAttempt(window.localStorage,id,nonce),
   record:(side,hash)=>{journal.recordHash(id,side,hash);},
   progress:onProgress
 });
 const {address,adapter}=await connectBrowserWallet(boundary.provider);
 if(getAddress(address)!==getAddress(expectedWallet))throw new Error('Wallet changed');
 const params={from:{adapter,chain:'Base_Sepolia' as const},to:{adapter,chain:'Ethereum_Sepolia' as const,recipientAddress:getAddress(address)},amount,token:'USDC' as const,config:{transferSpeed:review.speed}};
 onProgress('Rechecking fees…');
 const quote=await quoteTestnet(params);
 if(!quote.gasFees?.length||quote.gasFees.some(g=>g.fees==null)||!Array.isArray(quote.fees)||quote.fees.some(f=>f.amount==null))throw new Error('Incomplete fee estimate');
 if(!Number.isSafeInteger(review.createdAt)||Date.now()<review.createdAt||Date.now()-review.createdAt>120000)throw new Error('Quote expired; review again');
 if(JSON.stringify({protocolFees:quote.fees,networkGas:quote.gasFees},(_key,value)=>typeof value==='bigint'?value.toString():value,2)!==review.fees)throw new Error('Fees changed; review a fresh quote');
 const accounts=await wrapped.request({method:'eth_accounts'});
 if(!accounts[0]||getAddress(accounts[0])!==getAddress(expectedWallet)||Number(await wrapped.request({method:'eth_chainId'}))!==84532)throw new Error('Wallet or source network changed');
 window.localStorage.setItem('circle-testnet-intent:'+id,JSON.stringify({wallet:getAddress(address),recipient:getAddress(address),amount,speed:review.speed,source:6,destination:0,asset:'USDC'}));
 journal.create(id);journal.advance(id,'quoted');journal.advance(id,'authorized');journal.advance(id,'submitted');
 boundary.activate();
 onProgress('Transfer recorded; awaiting wallet approval…');
 const kit=new BridgeKit();
 kit.on('approve',()=>onProgress('Approval step reported by SDK'));
 kit.on('fetchAttestation',()=>onProgress('Attestation step reported by SDK'));
 kit.on('burn',()=>onProgress('Burn step reported by SDK — awaiting attestation or mint'));
 kit.on('mint',()=>onProgress('Mint step reported by SDK — settlement verification pending'));
 try{
 const result=await kit.bridge(params);
 window.localStorage.setItem('circle-testnet-result:'+id,JSON.stringify(result,(_key,value)=>typeof value==='bigint'?value.toString():value));
 boundary.close();
 journal.advance(id,boundary.canCancel()||result.state==='error'&&boundary.closedWithoutBurn()?'cancelled':'recovery-required');
 return {id,result};
 }catch(error){boundary.close();journal.advance(id,boundary.closedWithoutBurn()?'cancelled':'recovery-required');throw error;}finally{boundary.close();}
 });
}
// UI invokes only after a displayed quote and explicit user confirmation.
// Even successful SDK results require independent settlement inspection.
