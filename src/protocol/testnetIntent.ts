import {getAddress} from 'viem';
import {validateStablecoinAmount} from './bridgeKit';
import type {JournalStorage} from './journal';
// Old testnet records predate intent persistence. They remain inspectable using
// the on-chain wallet/message; new records must match the persisted review.
export function bindSavedTestnetIntent(storage:JournalStorage,id:string,account:string,amount:bigint,message:string){
 const raw=storage.getItem('circle-testnet-intent:'+id);
 if(raw===null)return {legacy:true};
 const intent=JSON.parse(raw);
 const threshold=intent?.speed==='FAST'?1000:intent?.speed==='SLOW'?2000:0;
 if(!threshold||intent.source!==6||intent.destination!==0||intent.asset!=='USDC'||getAddress(intent.wallet)!==getAddress(account)||getAddress(intent.recipient)!==getAddress(account)||validateStablecoinAmount(intent.amount)!==amount||!/^0x[0-9a-fA-F]+$/.test(message)||message.length<754||BigInt('0x'+message.slice(282,290))!==BigInt(threshold))throw Error('Saved testnet review does not match source evidence');
 return {legacy:false};
}
