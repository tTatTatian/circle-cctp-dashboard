import type {EIP1193Provider,Hex} from 'viem';
import {quoteOnlyProvider} from './quoteOnlyProvider';
// Exactly one matching destination transaction is allowed, and only a raw
// EIP-1193 4001 rejection can release the reservation. All unknown errors lock.
export function onlyReviewedMint(provider:EIP1193Provider,intent:{account:string;target:string;data:Hex},onRejected:()=>void,onHash?:(hash:Hex)=>void):EIP1193Provider{
 const read=quoteOnlyProvider(provider);
 let attempted=false;
 return Object.freeze({request:async(args:{method:string;params?:unknown})=>{
  if(args.method!=='eth_sendTransaction')return Reflect.apply(read.request,read,[args]);
  if(attempted)throw Error('Repeated mint request prohibited');
  const params=args.params;
  const tx=Array.isArray(params)&&params.length===1?params[0]:null;
  const equal=(a:unknown,b:string)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
  if(!tx||!equal(tx.from,intent.account)||!equal(tx.to,intent.target)||!equal(tx.data,intent.data)||(tx.value!==undefined&&tx.value!=='0x0'&&tx.value!=='0x00'))throw Error('Destination wallet request does not match reviewed mint');
  // Reserve synchronously before awaiting the chain check so concurrent requests cannot both pass.
  attempted=true;
  if(Number(await provider.request({method:'eth_chainId'}))!==11155111||tx.chainId!==undefined&&Number(tx.chainId)!==11155111)throw Error('Wrong destination wallet chain');
  let result:unknown;
  try{result=await Reflect.apply(provider.request,provider,[args]);}
  catch(error){if(error&&typeof error==='object'&&'code' in error&&error.code===4001)onRejected();throw error;}
  if(typeof result!=='string'||!/^0x[0-9a-fA-F]{64}$/.test(result))throw Error('Mint response missing valid hash; inspect destination');
  onHash?.(result as Hex);
  return result;
 }}) as EIP1193Provider;
}
