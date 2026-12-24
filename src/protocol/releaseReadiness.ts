import {rolloutStage,resolveOrderedMainnetCapability,verifiedMainnetCapabilities,type ExecutionRoute} from './executionCapabilities';
import {selectRoute} from './routing';
import {usdcV2Domains} from './registry';
import {usdcEvmDomains,documentedUsdcNetwork} from './usdcEvmNetworks';
export const releaseRequirements=Object.freeze(['consensusAuthenticated','historicalStateVerified','independentExecutionReplayed','recoveryVerified','walletPreflightVerified','routeAdapterVerified','liveSettlementVerified'] as const);
export type ReleaseRequirement=typeof releaseRequirements[number];
// This report intentionally cannot enable a route. Runtime capability registration remains separate.
export function assessReleaseRequirements(evidence:Partial<Record<ReleaseRequirement,boolean>>){
 return releaseRequirements.filter(k=>evidence[k]!==true);
}
export function releaseRouteReport(){
 const domains=[...new Set([4,...usdcV2Domains.map(x=>x.domain)])];
 const routes:ExecutionRoute[]=[];
 for(const asset of ['USDC','EURC'] as const){
 for(const source of asset==='EURC'?[0,6]:domains)for(const destination of asset==='EURC'?[0,6]:domains){
 const documented=selectRoute(asset,source,destination);if(!documented.protocol)continue;
 for(const speed of ['SLOW','FAST'] as const){
 if(asset==='USDC'&&speed==='FAST'&&!documented.fast)continue;
 routes.push({asset,source,destination,protocol:documented.protocol,speed});
 }
 }
 }
 return routes.map(route=>({route,stage:rolloutStage(route),enabled:resolveOrderedMainnetCapability(route,verifiedMainnetCapabilities)!==null,sourcePublicRpcCount:usdcEvmDomains.some(d=>d===route.source)?documentedUsdcNetwork(route.source).urls.length:0,destinationPublicRpcCount:usdcEvmDomains.some(d=>d===route.destination)?documentedUsdcNetwork(route.destination).urls.length:0}));
}
