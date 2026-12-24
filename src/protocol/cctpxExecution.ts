import {BridgeKit,type BridgeParams} from '@circle-fin/bridge-kit';
import {getAddress,type EIP1193Provider} from 'viem';
import {connectBrowserWallet} from './walletQuote';
import {evmSdkChains} from './evmRoute';
import {resolveOrderedMainnetCapability,verifiedMainnetCapabilities,type ExecutionRoute} from './executionCapabilities';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
const serialize=(v:unknown)=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?x.toString():x);
export async function executeCctpx(provider:EIP1193Provider,route:ExecutionRoute,review:{wallet:string;recipient:string;amount:string;fees:string;createdAt:number}){
 if(route.protocol!=='CCTPX'||route.asset!=='EURC'||!resolveOrderedMainnetCapability(route,verifiedMainnetCapabilities))throw new Error('Unverified CCTPx route');
 if(!/^\d+(\.\d+)?$/.test(review.amount)||!/[1-9]/.test(review.amount))throw new Error('Invalid amount');
 return withRecoveryLock(async()=>{
 const journal=new TransferJournal(window.localStorage,'mainnet');
 if(journal.outstanding().length)throw new Error('Recover outstanding transfer first');
 const {address,adapter}=await connectBrowserWallet(provider);
 if(getAddress(address)!==getAddress(review.wallet))throw new Error('Wallet changed');
 const from=evmSdkChains[route.source],to=evmSdkChains[route.destination];
 if(!from||!to||from===to)throw new Error('Invalid EVM route');
 const params:BridgeParams={from:{adapter,chain:from as BridgeParams['from']['chain']},to:{adapter,chain:to as BridgeParams['to']['chain'],recipientAddress:getAddress(review.recipient)},token:route.asset as BridgeParams['token'],amount:review.amount,config:{transferSpeed:route.speed}};
 const kit=new BridgeKit();
 const estimate=await kit.estimate(params);
 if(!estimate.quote||!Array.isArray(estimate.gasFees)||estimate.gasFees.some(g=>g.fees==null)||!Array.isArray(estimate.fees)||estimate.fees.some(f=>f.amount==null))throw new Error('Incomplete quote');
 if(!Number.isSafeInteger(review.createdAt)||Date.now()<review.createdAt||Date.now()-review.createdAt>120000||serialize({protocolFees:estimate.fees,networkGas:estimate.gasFees})!==review.fees)throw new Error('Review fresh quote');
 const accounts=await provider.request({method:'eth_accounts'});
 if(!accounts[0]||getAddress(accounts[0])!==getAddress(review.wallet))throw new Error('Wallet changed');
 const id=crypto.randomUUID();
 window.localStorage.setItem('circle-mainnet-intent:'+id,serialize({route,review}));
 journal.create(id);journal.advance(id,'quoted');journal.advance(id,'authorized');journal.advance(id,'submitted');
 kit.on('transfer',p=>{window.localStorage.setItem('circle-cctpx-transfer:'+id,serialize(p.values));if(p.values.transactionHash)journal.recordHash(id,'sourceTx',p.values.transactionHash);});
 kit.on('forward',p=>{window.localStorage.setItem('circle-cctpx-forward:'+id,serialize(p.values));if(p.values.transactionHash)journal.recordHash(id,'destinationTx',p.values.transactionHash);});
 try{
 const result=await kit.bridge({...params,quote:estimate.quote});
 window.localStorage.setItem('circle-mainnet-result:'+id,serialize(result));
 journal.advance(id,'recovery-required');
 return {id,result};
 }catch(e){journal.advance(id,'recovery-required');throw e;}
 });
}
// Never restart bridge after an uncertain submission. Batch-only recovery and
// independent destination verification must be integrated before activation.
