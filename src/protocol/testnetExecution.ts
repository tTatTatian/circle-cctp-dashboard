import {BridgeKit} from '@circle-fin/bridge-kit';
import {getAddress,type EIP1193Provider} from 'viem';
import {switchToBaseSepolia} from './testnetProvider';
import {connectBrowserWallet,quoteTestnet} from './walletQuote';
import {validateStablecoinAmount} from './bridgeKit';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
export async function executeTestnetUsdc(provider:EIP1193Provider,amount:string,expectedWallet:string,review:{fees:string;createdAt:number;speed:'FAST'|'SLOW'},onProgress:(message:string,hash?:string,chain?:number)=>void=()=>{}){
 const units=validateStablecoinAmount(amount);
 if(units<=0n)throw new Error('Amount must be positive');
 return withRecoveryLock(async()=>{
 const journal=new TransferJournal(window.localStorage);
 if(journal.outstanding().length)throw new Error('Inspect outstanding transfer before starting another');
 onProgress('Checking wallet and source network…');
 let approvalSent=false;
 let uncertain=false;let broadcast=false;let rejected=false;
 const observed=new Proxy(provider,{get(target,prop){if(prop==='request')return async(args:{method:string;params?:unknown})=>{
 const send=target.request.bind(target) as (args:{method:string;params?:unknown})=>Promise<unknown>;
 const chain=args.method==='eth_sendTransaction'?Number(await send({method:'eth_chainId'})):0;
 const tx=(args.params as [{data?:string;to?:string}]|undefined)?.[0];
 const isApproval=chain===84532&&tx?.to?.toLowerCase()==='0x036cbd53842c5426634e7929541ec2318f3dcf7e'&&['0x095ea7b3','0x39509351'].includes(tx?.data?.slice(0,10)??'');
 if(chain&&approvalSent&&!isApproval){onProgress('Approval submitted — preparing next wallet confirmation…');await new Promise(resolve=>setTimeout(resolve,2000));approvalSent=false;}
 if(args.method==='eth_sendTransaction')onProgress('Awaiting wallet transaction approval…');
 let result:unknown;
 if(chain)uncertain=true;
 try{result=await send(args);}catch(e){if(chain&&(e as {code?:number})?.code===4001){uncertain=false;rejected=true;}throw e;}
 if(chain){broadcast=true;uncertain=false;if(isApproval)approvalSent=true;}
 if(chain&&typeof result==='string'&&/^0x[0-9a-fA-F]{64}$/.test(result))onProgress('Transaction broadcast',result,chain);
 return result;
 };const value=Reflect.get(target,prop,target);return typeof value==='function'?value.bind(target):value;}});
 const wrapped=await switchToBaseSepolia(observed);
 const {address,adapter}=await connectBrowserWallet(wrapped);
 if(getAddress(address)!==getAddress(expectedWallet))throw new Error('Wallet changed');
 const params={from:{adapter,chain:'Base_Sepolia' as const},to:{adapter,chain:'Ethereum_Sepolia' as const,recipientAddress:getAddress(address)},amount,token:'USDC' as const,config:{transferSpeed:review.speed}};
 onProgress('Rechecking fees…');
 const quote=await quoteTestnet(params);
 if(!quote.gasFees?.length||quote.gasFees.some(g=>g.fees==null)||!Array.isArray(quote.fees)||quote.fees.some(f=>f.amount==null))throw new Error('Incomplete fee estimate');
 if(!Number.isSafeInteger(review.createdAt)||Date.now()<review.createdAt||Date.now()-review.createdAt>120000)throw new Error('Quote expired; review again');
 if(JSON.stringify({protocolFees:quote.fees,networkGas:quote.gasFees},(_key,value)=>typeof value==='bigint'?value.toString():value,2)!==review.fees)throw new Error('Fees changed; review a fresh quote');
 const accounts=await wrapped.request({method:'eth_accounts'});
 if(!accounts[0]||getAddress(accounts[0])!==getAddress(expectedWallet)||Number(await wrapped.request({method:'eth_chainId'}))!==84532)throw new Error('Wallet or source network changed');
 const id=crypto.randomUUID();
 window.localStorage.setItem('circle-testnet-intent:'+id,JSON.stringify({wallet:getAddress(address),recipient:getAddress(address),amount,speed:review.speed,source:6,destination:0,asset:'USDC'}));
 journal.create(id);journal.advance(id,'quoted');journal.advance(id,'authorized');journal.advance(id,'submitted');
 onProgress('Transfer recorded; awaiting wallet approval…');
 const kit=new BridgeKit();
 kit.on('approve',()=>onProgress('Approval step reported by SDK'));
 kit.on('fetchAttestation',()=>onProgress('Attestation step reported by SDK'));
 kit.on('burn',p=>{if(p.values.txHash){journal.recordHash(id,'sourceTx',p.values.txHash);onProgress('Burn reported; awaiting attestation or mint',p.values.txHash,84532);}});
 kit.on('mint',p=>{if(p.values.txHash){journal.recordHash(id,'destinationTx',p.values.txHash);onProgress('Mint reported; settlement verification pending',p.values.txHash,11155111);}});
 try{
 const result=await kit.bridge(params);
 window.localStorage.setItem('circle-testnet-result:'+id,JSON.stringify(result,(_key,value)=>typeof value==='bigint'?value.toString():value));
 journal.advance(id,rejected&&!broadcast&&!uncertain?'cancelled':'recovery-required');
 return {id,result};
 }catch(error){journal.advance(id,rejected&&!broadcast&&!uncertain?'cancelled':'recovery-required');throw error;}
 });
}
// Not wired to UI. Requires displayed quote and explicit user confirmation before invocation.
// Even successful SDK results require independent settlement inspection.
