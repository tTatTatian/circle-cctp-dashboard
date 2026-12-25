import {selectRoute} from './routing';
export type ProtocolFee={minimumFeeBps:number;forwardFeeUnits?:string};
type FeeResult=ProtocolFee|{unavailable:string};
export function parseUsdcFees(payload:unknown,fastSupported:boolean,forward=false):{standard:FeeResult;fast:FeeResult}{
 if(!Array.isArray(payload))throw Error('Unexpected Circle fee response');
 const rows:unknown[]=payload;
 function fee(threshold:number):FeeResult{
  const matching=rows.filter((x):x is {finalityThreshold:number;minimumFee:unknown}=>Boolean(x&&typeof x==='object'&&'finalityThreshold' in x&&x.finalityThreshold===threshold&&'minimumFee' in x));
  if(matching.length!==1)return {unavailable:'No unique minimum fee from Circle'};
  const value=matching[0].minimumFee;
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>=10000)return {unavailable:'Invalid minimum fee from Circle'};
  if(!forward)return {minimumFeeBps:value};
  const raw=(matching[0] as {forwardFee?:{med?:unknown}}).forwardFee?.med;
  if(!(typeof raw==='string'&&/^\d{1,78}$/.test(raw)||typeof raw==='number'&&Number.isSafeInteger(raw)&&raw>=0))return {unavailable:'Missing or invalid Circle forwarding fee'};
  return {minimumFeeBps:value,forwardFeeUnits:String(raw)};
 }
 return {standard:fee(2000),fast:fastSupported?fee(1000):{unavailable:'Fast Transfer is not supported on this source network'}};
}
// Public fee discovery supports all documented V2 domains without a wallet.
// Fees are rates, not complete transfer quotes, and never enable execution.
export async function discoverUsdcProtocolFees(source:number,destination:number,forward=false){
 const route=selectRoute('USDC',source,destination);
 if(route.protocol!=='CCTP_V2')throw Error('No V2 fee endpoint for this route');
 const response=await fetch('https://iris-api.circle.com/v2/burn/USDC/fees/'+source+'/'+destination+(forward?'?forward=true':''),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Circle fee lookup HTTP '+response.status);
 return parseUsdcFees(await response.json(),route.fast,forward);
}
