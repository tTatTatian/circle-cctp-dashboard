import { BridgeKit, type BridgeParams, type BridgeEstimateResult } from '@circle-fin/bridge-kit';
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2';
import type { EIP1193Provider } from 'viem';
import { validateStablecoinAmount } from './bridgeKit';

export async function connectBrowserWallet(provider: EIP1193Provider) {
 const accounts=await provider.request({method:'eth_requestAccounts'});
 if(!accounts.length || !/^0x[0-9a-fA-F]{40}$/.test(accounts[0])) throw new Error('No valid EVM wallet account');
 return {address:accounts[0],adapter:await createViemAdapterFromProvider({provider})};
}
const testChains=new Set(['Ethereum_Sepolia','Base_Sepolia']);
export async function quoteTestnet(params: BridgeParams): Promise<BridgeEstimateResult> {
 validateStablecoinAmount(params.amount);
 if(!testChains.has(String(params.from.chain)) || !testChains.has(String(params.to.chain)) || params.from.chain===params.to.chain) throw new Error('Only distinct Ethereum and Base testnet routes are enabled for quote development');
 if(params.token!==undefined && params.token!=='USDC' && params.token!=='EURC') throw new Error('Unsupported asset');
 return new BridgeKit().estimate(params);
}
// No bridge() invocation. Mainnet and transaction execution remain disabled.
