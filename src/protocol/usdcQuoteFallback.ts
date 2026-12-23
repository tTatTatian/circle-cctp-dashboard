import type {discoverUsdcProtocolFees} from './usdcFeeDiscovery';
type ProtocolFees=Awaited<ReturnType<typeof discoverUsdcProtocolFees>>;
type Speed='standard'|'fast';
type Estimate<T>=T|{unavailable:string};
export type RatePreview=({minimumFeeBps:number}|{unavailable:string})&{protocolOnly:true;sdkUnavailable?:string};
export function mergeUsdcFeePreview<T extends object>(sdk:Record<Speed,Estimate<T>>,fees:ProtocolFees):Record<Speed,Estimate<T>|RatePreview>{
 const select=(mode:Speed):Estimate<T>|RatePreview=>{
  const estimate=sdk[mode];
  if(!('unavailable' in estimate))return estimate;
  const unavailable=typeof estimate.unavailable==='string'?estimate.unavailable:'SDK estimate unavailable';
  return {...fees[mode],protocolOnly:true,sdkUnavailable:unavailable};
 };
 return {standard:select('standard'),fast:select('fast')};
}
