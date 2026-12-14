import { createSolanaKitAdapterFromProvider, type CreateAdapterFromProviderParams } from '@circle-fin/adapter-solana-kit';
import { BridgeKit } from '@circle-fin/bridge-kit';
import { isAddress } from 'viem';
import { validateStablecoinAmount } from './bridgeKit';
type PublicKeyProvider = {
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
 signTransaction:transaction=>wallet.signTransaction(transaction)
});
export async function quoteSolanaDevnet(provider:CreateAdapterFromProviderParams['provider'],recipientAddress:string,amount:string){
 validateStablecoinAmount(amount);
 if(!isAddress(recipientAddress)) throw new Error('Invalid EVM recipient');
 const adapter=createSolanaKitAdapterFromProvider({provider});
 return new BridgeKit().estimate({from:{adapter,chain:'Solana_Devnet'},to:{chain:'Base_Sepolia',recipientAddress,useForwarder:true},amount,token:'USDC',config:{transferSpeed:'SLOW'}});
}
// Quote only. No signing or broadcast.

export async function quoteSolanaMainnet(provider:CreateAdapterFromProviderParams['provider'],recipientAddress:string,amount:string,speed:'FAST'|'SLOW'){
 validateStablecoinAmount(amount);
 if(!isAddress(recipientAddress))throw new Error('Invalid EVM recipient');
 const adapter=createSolanaKitAdapterFromProvider({provider});
 return new BridgeKit().estimate({from:{adapter,chain:'Solana'},to:{chain:'Base',recipientAddress,useForwarder:true},amount,token:'USDC',config:{transferSpeed:speed}});
}
