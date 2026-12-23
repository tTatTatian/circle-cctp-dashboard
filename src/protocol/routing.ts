import { usdcV2Domains } from './registry';

export type Asset = 'USDC' | 'EURC';
export type Protocol = 'CCTP_V2' | 'CCTP_V1' | 'CCTPX';
const domains = new Set<number>(usdcV2Domains.map(x => x.domain));
const fast = new Set([0,2,3,5,6,10,11,12,14,21,22,25,28,30,37]);
export const cctpxCandidateDomains=[0,1,2,3,6,7,14,19,21,26] as const;
const cctpxDomains=new Set<number>(cctpxCandidateDomains);
const forwarding = new Set([0,1,2,3,5,6,7,10,11,12,13,14,15,16,18,19,21,22,26,28,32,33,37]);
export type Route = { protocol: Protocol | null; executionEnabled: false; reason: string; fast: boolean; forwarding: boolean };
export function selectRoute(asset: Asset, source: number, destination: number): Route {
 const result = (protocol: Protocol | null, reason: string, supportsFast=false, supportsForwarding=false): Route => ({protocol,reason,fast:supportsFast,forwarding:supportsForwarding,executionEnabled:false});
 if(source===destination) return result(null,'Source and destination must differ');
 if(asset==='EURC') return cctpxDomains.has(source)&&cctpxDomains.has(destination) ? result('CCTPX','Candidate only: live token registry and speed-specific SDK quote required') : result(null,'Outside CCTPx EVM candidate networks');
 if(asset!=='USDC') return result(null,'Unsupported asset');
 if(destination===4) return result(null,'V1 source burns deprecated outside Noble; no verified inbound route');
 if(source===4) return domains.has(destination) ? result('CCTP_V1','Noble outbound destination and legacy mint availability require verification') : result(null,'Unsupported destination');
 if(!domains.has(source)||!domains.has(destination)) return result(null,'Unsupported USDC domain');
 return result('CCTP_V2','Contract, wallet and runtime verification pending',fast.has(source),forwarding.has(destination));
}
// Circle V1 deprecation: https://developers.circle.com/cctp/v1
// Capabilities: https://developers.circle.com/crosschain-transfers/supported-blockchains
