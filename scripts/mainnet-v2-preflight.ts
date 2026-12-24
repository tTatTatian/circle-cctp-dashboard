import {inspectMainnetV2Route} from '../src/protocol/mainnetV2Preflight';
import {documentedUsdcNetwork,usdcEvmDomains} from '../src/protocol/usdcEvmNetworks';
import {usdcV2Domains} from '../src/protocol/registry';
import {verifiedMainnetCapabilities} from '../src/protocol/executionCapabilities';
async function main(){
 const results=await Promise.all([[6,0],[0,6]].map(async ([source,destination])=>{
  try{return {source,destination,report:await inspectMainnetV2Route(source,destination,1000000n),releaseAuthorized:false};}
  catch(e){return {source,destination,blocked:e instanceof Error?e.message.split('\n')[0]:String(e),releaseAuthorized:false};}
 }));
 const domains=usdcV2Domains.map(n=>({domain:n.domain,name:n.name,adapter:usdcEvmDomains.some(d=>d===n.domain)?'EVM V2 candidate':'Non-EVM-specific adapter verification required',publicEndpoints:usdcEvmDomains.some(d=>d===n.domain)?documentedUsdcNetwork(n.domain).urls.length:0}));
 console.log(JSON.stringify({version:1,results,domains,legacyNoble:'Outbound V1 only; dedicated adapter and legacy destination mint verification required',eurc:'Separate CCTPx authenticated recovery and registry proof required',releaseCapabilities:verifiedMainnetCapabilities.length},(_,v)=>typeof v==='bigint'?v.toString():v,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
