import {getAddress,parseAbi} from 'viem';
import {independentRead} from './conventionalRpc';
import {requireAgreement} from './conventionalCctp';
// Chainlink ETH/USD display only; never used to authorize a transaction.
const feeds:Record<number,string>={0:'0x5f4ec3df9cbd43714fe2740f5e3616155c5b8419',6:'0x71041dddad3595f9ced3dccfbe3d1f4b0a16bb70'};
const abi=parseAbi(['function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)','function decimals() view returns (uint8)','function description() view returns (string)']);
export type EthUsdRate={answer:bigint;decimals:number;updatedAt:number;roundId:bigint};
const maxAgeMs=7200000;
export function validEthUsdRate(r:EthUsdRate,now=Date.now()){
 return r.answer>0n&&r.roundId>0n&&Number.isInteger(r.decimals)&&r.decimals>=0&&r.decimals<=18&&Number.isSafeInteger(r.updatedAt)&&r.updatedAt>0&&r.updatedAt<=now&&now-r.updatedAt<=maxAgeMs;
}
export function formatEthUsd(wei:bigint,rate:EthUsdRate|undefined,now=Date.now()){
 if(wei<0n||!rate||!validEthUsdRate(rate,now))return 'USD estimate unavailable';
 const denominator=10n**BigInt(18+rate.decimals),numerator=wei*rate.answer*100n;
 if(numerator>0n&&numerator<denominator)return '≈ <$0.01';
 const cents=(numerator+denominator/2n)/denominator;
 return '≈ $'+(cents/100n).toString()+'.'+(cents%100n).toString().padStart(2,'0');
}
export async function readEthUsdRate(domain:number){
 const address=getAddress(feeds[domain]);
 const heads=await independentRead(domain,'ETH/USD display head',c=>c.getBlockNumber());
 const blockNumber=heads[0]<heads[1]?heads[0]:heads[1];
 const rate=requireAgreement(await independentRead(domain,'ETH/USD display rate',async c=>{
  const [round,decimals,description]=await Promise.all([c.readContract({address,abi,functionName:'latestRoundData',blockNumber}),c.readContract({address,abi,functionName:'decimals',blockNumber}),c.readContract({address,abi,functionName:'description',blockNumber})]);
  if(description.trim()!=='ETH / USD'||round[3]>BigInt(Math.floor(Number.MAX_SAFE_INTEGER/1000)))throw Error('Wrong ETH/USD feed');
  const r={answer:round[1],decimals,updatedAt:Number(round[3])*1000,roundId:round[0]};
  if(!validEthUsdRate(r))throw Error('Stale ETH/USD rate');return r;
 }));
 return rate;
}
