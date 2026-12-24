import {selectRoute} from './routing';
import type {Protocol} from './routing';
export type ExecutionRoute={asset:string;source:number;destination:number;protocol:Protocol;speed:'FAST'|'SLOW'};
export type VerifiedCapability=ExecutionRoute&{adapterId:string;registryVerified:boolean;walletVerified:boolean;recoveryVerified:boolean;receiptVerified:boolean;regressionVerified:boolean};
export function resolveExecutionCapability(route:ExecutionRoute,capabilities:readonly VerifiedCapability[]){
 if(route.source===route.destination)return null;
 const matches=capabilities.filter(c=>c.asset===route.asset&&c.source===route.source&&c.destination===route.destination&&c.protocol===route.protocol&&c.speed===route.speed);
 if(matches.length!==1)return null;
 const c=matches[0];
 return c.adapterId.trim()&&c.registryVerified===true&&c.walletVerified===true&&c.recoveryVerified===true&&c.receiptVerified===true&&c.regressionVerified===true?c:null;
}
// Only release-reviewed adapter capabilities belong here. Never populate from wallet or quote input.
export const verifiedMainnetCapabilities:readonly VerifiedCapability[]=Object.freeze([]);

const directions=[[6,0],[0,6]] as const;
const first=(asset:'USDC'|'EURC',speed:'SLOW'|'FAST')=>directions.map(([source,destination]):ExecutionRoute=>({asset,source,destination,protocol:asset==='USDC'?'CCTP_V2':'CCTPX',speed}));
export function rolloutStage(route:ExecutionRoute):1|2|3|4|null{
 const documented=selectRoute(route.asset as 'USDC'|'EURC',route.source,route.destination);
 if(documented.protocol!==route.protocol||!['SLOW','FAST'].includes(route.speed)||route.protocol==='CCTP_V1'&&(route.source!==4||route.speed!=='SLOW')||route.asset==='USDC'&&route.speed==='FAST'&&!documented.fast)return null;
 const pair=directions.some(([s,d])=>s===route.source&&d===route.destination);
 if(pair&&route.asset==='USDC')return route.speed==='SLOW'?1:2;
 if(pair&&route.asset==='EURC')return 3;
 if(route.asset==='USDC')return 4;
 return null;
}
export function resolveOrderedMainnetCapability(route:ExecutionRoute,capabilities:readonly VerifiedCapability[]){
 const stage=rolloutStage(route);
 if(!stage)return null;
 const prerequisites=[...(stage>1?first('USDC','SLOW'):[]),...(stage>2?first('USDC','FAST'):[]),...(stage>3?[...first('EURC','SLOW'),...first('EURC','FAST')]:[])];
 if(prerequisites.some(r=>!resolveExecutionCapability(r,capabilities)))return null;
 return resolveExecutionCapability(route,capabilities);
}
// Registration remains separate from public preflight observations; neither a
// quoted fee nor a successful eth_call adds a verified execution capability.
