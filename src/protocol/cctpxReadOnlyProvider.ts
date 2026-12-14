import type {EIP1193Provider} from 'viem';
const allowed=new Set(['eth_accounts','eth_requestAccounts','eth_chainId','eth_call','eth_getCode','eth_getBalance','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getBlockByNumber','eth_blockNumber','eth_getLogs','eth_getTransactionCount','eth_getStorageAt','wallet_getCallsStatus','wallet_getCapabilities']);
export function recoveryRpcAllowed(method:string){return allowed.has(method);}
export function readOnlyRecoveryProvider(provider:EIP1193Provider):EIP1193Provider{
 return new Proxy(provider,{get(target,key){
 if(key==='request')return (args:{method:string;params?:unknown})=>{
 if(!recoveryRpcAllowed(args.method))throw new Error('Recovery RPC prohibited: '+args.method);
 return Reflect.apply(target.request,target,[args]);
 };
 const value=Reflect.get(target,key,target);
 return typeof value==='function'?value.bind(target):value;
 }});
}
// This boundary blocks wallet signing and sending, including batch sends.
// It does not by itself establish trusted transfer intent or SDK safety.
