import {BridgeKit,type BridgeParams} from '@circle-fin/bridge-kit';
export async function discoverSpeedQuotes(params:BridgeParams,allowFast=true){
 const kit=new BridgeKit();
 async function estimate(speed:'FAST'|'SLOW'){
  try{
   const result=await kit.estimate({...params,config:{...params.config,transferSpeed:speed}});
   if(!Array.isArray(result.fees)||result.fees.some(f=>f.amount==null)||!result.gasFees?.length||result.gasFees.some(g=>g.fees==null))return {unavailable:'Incomplete fee estimate'};
   return {protocolFees:result.fees,networkGas:result.gasFees};
  }catch(e){return {unavailable:e instanceof Error?e.message:'Estimate unavailable'};}
 }
 const [standard,fast]=await Promise.all([estimate('SLOW'),allowFast?estimate('FAST'):Promise.resolve({unavailable:'Fast Transfer is not supported on this source network'})]);
 return {standard,fast};
}
