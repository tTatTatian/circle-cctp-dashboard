import type {EIP1193Provider} from 'viem';
const readMethods=new Set(['eth_accounts','eth_requestAccounts','eth_chainId','eth_call','eth_estimateGas','eth_gasPrice','eth_maxPriorityFeePerGas','eth_feeHistory','eth_getCode','eth_getBalance','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getBlockByNumber','eth_getBlockByHash','eth_blockNumber','eth_getLogs','eth_getTransactionCount','eth_getStorageAt','net_version','wallet_getCapabilities']);
// User explicitly requests a quote, so account access is allowed, never signing,
// wallet switching, sending, batch sending or arbitrary methods.
export function quoteOnlyProvider(provider:EIP1193Provider):EIP1193Provider{
 return Object.freeze({request:(args:{method:string;params?:unknown})=>{
 if(!readMethods.has(args.method))throw new Error('Quote RPC prohibited: '+args.method);
 return Reflect.apply(provider.request,provider,[args]);
 }}) as EIP1193Provider;
}
