import {numberToHex,type EIP1193Provider} from 'viem';
import {baseSepolia,sepolia} from 'viem/chains';
const chains=[baseSepolia,sepolia] as const;
export function testnetProvider(provider:EIP1193Provider):EIP1193Provider{
 const send=provider.request.bind(provider) as (args:{method:string;params?:unknown})=>Promise<unknown>;
 const request=(async(args:{method:string;params?:unknown})=>{
 if(args.method!=='wallet_switchEthereumChain')return send(args);
 const params=args.params as [{chainId:string}]|undefined;
 const chain=chains.find(c=>c.id===Number(params?.[0]?.chainId));
 if(!chain)throw new Error('Only Base Sepolia and Ethereum Sepolia are enabled');
 try{return await send(args);}catch(error){
 const e=error as {code?:number;data?:{originalError?:{code?:number}}};
 if(e?.code!==4902&&e?.data?.originalError?.code!==4902)throw error;
 await send({method:'wallet_addEthereumChain',params:[{chainId:numberToHex(chain.id),chainName:chain.name,nativeCurrency:chain.nativeCurrency,rpcUrls:[...chain.rpcUrls.default.http],blockExplorerUrls:[chain.blockExplorers.default.url]}]});
 return send(args);
 }
 }) as EIP1193Provider['request'];
 return new Proxy(provider,{get(target,prop){if(prop==='request')return request;const value=Reflect.get(target,prop,target);return typeof value==='function'?value.bind(target):value;}});
}
export async function switchToBaseSepolia(provider:EIP1193Provider){
 const wrapped=testnetProvider(provider);
 await wrapped.request({method:'wallet_switchEthereumChain',params:[{chainId:numberToHex(baseSepolia.id)}]});
 if(Number(await wrapped.request({method:'eth_chainId'}))!==baseSepolia.id)throw new Error('Source network mismatch');
 return wrapped;
}
