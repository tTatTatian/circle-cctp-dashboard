import { BridgeKit, type BridgeParams, type BridgeEstimateResult } from '@circle-fin/bridge-kit';
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2';
import type { EIP1193Provider } from 'viem';
import { validateStablecoinAmount } from './bridgeKit';

export async function connectBrowserWallet(provider: EIP1193Provider) {
 const send=provider.request.bind(provider) as (args:{method:string;params?:unknown})=>Promise<unknown>;
 const wrapped=new Proxy(provider,{get(target,prop){
 if(prop==='request')return (args:{method:string;params?:unknown})=>send(JSON.parse(JSON.stringify(args,(_key,value)=>typeof value==='bigint'?'0x'+value.toString(16):value)));
 const value=Reflect.get(target,prop,target);return typeof value==='function'?value.bind(target):value;
 }});
 const accounts=await wrapped.request({method:'eth_requestAccounts'});
 if(!accounts.length || !/^0x[0-9a-fA-F]{40}$/.test(accounts[0])) throw new Error('No valid EVM wallet account');
 return {address:accounts[0],adapter:await createViemAdapterFromProvider({provider:wrapped})};
}
const testChains=new Set(['Ethereum_Sepolia','Base_Sepolia']);
export async function quoteTestnet(params: BridgeParams): Promise<BridgeEstimateResult> {
 validateStablecoinAmount(params.amount);
 if(!testChains.has(String(params.from.chain)) || !testChains.has(String(params.to.chain)) || params.from.chain===params.to.chain) throw new Error('Only distinct Ethereum and Base testnet routes are enabled for quote development');
 if(params.token!==undefined && params.token!=='USDC' && params.token!=='EURC') throw new Error('Unsupported asset');
 try{return await new BridgeKit().estimate(params);}catch(e){throw new Error('Circle SDK estimate: '+(e instanceof Error?e.message:String(e)));}
}
// No bridge() invocation. Mainnet and transaction execution remain disabled.
