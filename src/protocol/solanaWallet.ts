import { createSolanaKitAdapterFromProvider, type CreateAdapterFromProviderParams } from '@circle-fin/adapter-solana-kit';
import { BridgeKit,type BridgeParams } from '@circle-fin/bridge-kit';
import {PublicKey} from '@solana/web3.js';
import {getAddress,isAddress,type EIP1193Provider} from 'viem';
import { validateStablecoinAmount } from './bridgeKit';
import {evmSdkChains} from './evmRoute';
import {selectRoute} from './routing';
import {connectBrowserWallet} from './walletQuote';
import {quoteOnlyProvider} from './quoteOnlyProvider';
import {discoverSpeedQuotes} from './speedQuotes';
export type PublicKeyProvider = {
 isConnected:boolean;
 publicKey:{toString():string}|null;
 connect():Promise<{publicKey:{toString():string}}>;
 disconnect():Promise<void>;
 signTransaction(transaction:unknown):Promise<unknown>;
};
export const withAddress=(wallet:PublicKeyProvider):CreateAdapterFromProviderParams['provider']=>({
 get isConnected(){return wallet.isConnected},
 get address(){return wallet.publicKey?.toString()},
 connect:async()=>({address:(await wallet.connect()).publicKey.toString()}),
 disconnect:()=>wallet.disconnect(),
 signTransaction:async()=>{throw Error('Solana quote signing prohibited');}
});
export async function quoteSolanaDevnet(provider:CreateAdapterFromProviderParams['provider'],recipientAddress:string,amount:string){
 validateStablecoinAmount(amount);
 if(!isAddress(recipientAddress)) throw new Error('Invalid EVM recipient');
 const adapter=createSolanaKitAdapterFromProvider({provider:solanaQuoteProvider(provider)});
 return new BridgeKit().estimate({from:{adapter,chain:'Solana_Devnet'},to:{chain:'Base_Sepolia',recipientAddress,useForwarder:true},amount,token:'USDC',config:{transferSpeed:'SLOW'}});
}
// Quote only. No signing or broadcast.

export async function quoteSolanaMainnet(provider:CreateAdapterFromProviderParams['provider'],recipientAddress:string,amount:string,speed:'FAST'|'SLOW'){
 validateStablecoinAmount(amount);
 if(!isAddress(recipientAddress))throw new Error('Invalid EVM recipient');
 const adapter=createSolanaKitAdapterFromProvider({provider});
 return new BridgeKit().estimate({from:{adapter,chain:'Solana'},to:{chain:'Base',recipientAddress,useForwarder:true},amount,token:'USDC',config:{transferSpeed:speed}});
}

export function solanaQuoteProvider(provider:CreateAdapterFromProviderParams['provider']):CreateAdapterFromProviderParams['provider']{
 return {get isConnected(){return provider.isConnected;},get address(){return provider.address;},connect:()=>provider.connect(),disconnect:async()=>{throw Error('Quote wallet disconnect prohibited');},signTransaction:async()=>{throw Error('Solana quote signing prohibited');}};
}
export function crossEcosystemQuoteRoute(source:number,destination:number,recipient:string){
 const route=selectRoute('USDC',source,destination);
 if(route.protocol!=='CCTP_V2'||!route.forwarding||(source===5)===(destination===5))throw Error('Unsupported cross-ecosystem forwarding route');
 const from=source===5?'Solana':evmSdkChains[source],to=destination===5?'Solana':evmSdkChains[destination];
 if(!from||!to)throw Error('No SDK adapter for this route');
 let recipientAddress:string;
 if(destination===5){const pk=new PublicKey(recipient);if(pk.toBase58()!==recipient||recipient==='11111111111111111111111111111111')throw Error('Invalid Solana recipient');recipientAddress=pk.toBase58();}
 else{if(!isAddress(recipient)||BigInt(recipient)===0n)throw Error('Invalid EVM recipient');recipientAddress=getAddress(recipient);}
 return {from,to,recipientAddress,fast:route.fast,executionEnabled:false as const};
}
// Estimate only; destination forwarding means no destination signer is needed.
export async function quoteCrossEcosystemUsdc(input:{source:number;destination:number;recipient:string;amount:string;evm?:EIP1193Provider;solana?:PublicKeyProvider}){
 validateStablecoinAmount(input.amount);
 const route=crossEcosystemQuoteRoute(input.source,input.destination,input.recipient);
 const adapter=input.source===5?(input.solana?createSolanaKitAdapterFromProvider({provider:solanaQuoteProvider(withAddress(input.solana))}):null):(input.evm?(await connectBrowserWallet(quoteOnlyProvider(input.evm))).adapter:null);
 if(!adapter)throw Error(input.source===5?'Open in a Solana wallet browser':'Open in an EVM wallet browser');
 const params:BridgeParams={from:{adapter,chain:route.from as BridgeParams['from']['chain']},to:{chain:route.to as BridgeParams['to']['chain'],recipientAddress:route.recipientAddress,useForwarder:true},amount:input.amount,token:'USDC'};
 return discoverSpeedQuotes(params,route.fast);
}
