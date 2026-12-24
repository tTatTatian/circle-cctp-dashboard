import {BridgeKit} from '@circle-fin/bridge-kit';
import {getAddress,type EIP1193Provider} from 'viem';
import {prepareEvmRoute} from './evmRoute';
import {connectBrowserWallet} from './walletQuote';
import {resolveOrderedMainnetCapability,verifiedMainnetCapabilities,type ExecutionRoute} from './executionCapabilities';
import {TransferJournal} from './journal';
import {validateStablecoinAmount} from './bridgeKit';
import {createMainnetV2SubmissionBoundary,mainnetV2JournalHooks} from './mainnetV2Boundary';
import {withRecoveryLock} from './recoveryLock';
const serialize=(value:unknown)=>JSON.stringify(value,(_key,v)=>typeof v==='bigint'?v.toString():v);
export async function executeEvmUsdc(provider:EIP1193Provider,route:ExecutionRoute,review:{wallet:string;recipient:string;amount:string;fees:string;createdAt:number;maxFee:string}){
 if(route.asset!=='USDC'||route.protocol!=='CCTP_V2'||!resolveOrderedMainnetCapability(route,verifiedMainnetCapabilities))throw new Error('Route execution not verified');
 return withRecoveryLock(async()=>{
 const journal=new TransferJournal(window.localStorage,'mainnet');
 if(journal.outstanding().length)throw new Error('Recover outstanding mainnet transfer first');
 const amount=validateStablecoinAmount(review.amount),maxFee=/^0(?:\.0{1,6})?$/.test(review.maxFee)?0n:validateStablecoinAmount(review.maxFee);
 if(maxFee>=amount)throw Error('Invalid reviewed maximum fee');
 const id=crypto.randomUUID();
 const boundary=createMainnetV2SubmissionBoundary(provider,route,{wallet:review.wallet,recipient:review.recipient,amount,maxFee},mainnetV2JournalHooks(window.localStorage,id,route,{wallet:review.wallet,amount,maxFee}));
 const {address,adapter}=await connectBrowserWallet(boundary.provider);
 if(getAddress(address)!==getAddress(review.wallet))throw new Error('Wallet changed');
 const params=prepareEvmRoute({...route,asset:'USDC',amount:review.amount,recipient:review.recipient},adapter);
 const kit=new BridgeKit();
 const quote=await kit.estimate(params);
 if(!quote.gasFees?.length||quote.gasFees.some(g=>g.fees==null)||!Array.isArray(quote.fees)||quote.fees.some(f=>f.amount==null))throw new Error('Incomplete fees');
 if(!Number.isSafeInteger(review.createdAt)||Date.now()<review.createdAt||Date.now()-review.createdAt>120000||serialize({protocolFees:quote.fees,networkGas:quote.gasFees})!==review.fees)throw new Error('Review a fresh quote');
 const accounts=await provider.request({method:'eth_accounts'});
 if(!accounts[0]||getAddress(accounts[0])!==getAddress(review.wallet))throw new Error('Wallet changed');
 window.localStorage.setItem('circle-mainnet-intent:'+id,serialize({route,review}));
 journal.create(id);journal.advance(id,'quoted');journal.advance(id,'authorized');journal.advance(id,'submitted');
 boundary.activate();
 try{
 const result=await kit.bridge(params);
 window.localStorage.setItem('circle-mainnet-result:'+id,serialize(result));
 boundary.close();
 journal.advance(id,result.state==='error'&&boundary.closedWithoutBurn()?'cancelled':'recovery-required');
 return {id,result};
 }catch(error){boundary.close();journal.advance(id,boundary.closedWithoutBurn()?'cancelled':'recovery-required');throw error;}finally{boundary.close();}
 });
}
// Not UI-enabled. Independent recovery and receipt verification required before capability registration.
