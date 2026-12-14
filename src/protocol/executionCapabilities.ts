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
