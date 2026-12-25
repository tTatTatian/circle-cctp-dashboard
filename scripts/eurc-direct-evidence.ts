import {quoteEurcDirect} from '../src/protocol/eurcDirectPlan';
import {observeEurcEndpoint,liveEurcFastCapacity} from '../src/protocol/eurcDirectPreflight';
import {fetchMainnetEurcRegistry} from '../src/protocol/cctpxRegistry';
import {writeFileSync} from 'node:fs';
const wallet='0x1111111111111111111111111111111111111111'; // public quote-only fixture; no private key
const report:{kind:string;route?:string;status:string;details?:unknown}[]=[];
async function check(kind:string,route:string,run:()=>Promise<unknown>){
 try{report.push({kind,route,status:'observed',details:await run()});}
 catch(e){report.push({kind,route,status:'unavailable',details:e instanceof Error?e.message.split('\n')[0]:String(e)});}
}
async function main(){
 const registry=await fetchMainnetEurcRegistry(6,0);
 // Sequential route identity and quote checks avoid unnecessary public RPC bursts.
 for(const d of registry.deployments){
  await check('deployment',String(d.domainId),()=>observeEurcEndpoint(d.domainId,d.domainId===6?0:6,d.tokenAddress,d.tokenManagerAddress));
 }
 await check('fast allowance','EURC',()=>liveEurcFastCapacity(1000000n));
 for(const [source,destination] of [[6,0],[0,6]]){
  for(const speed of ['SLOW','FAST'] as const){
   await check('direct Iris quote',source+'→'+destination+' '+speed,async()=>{
    const {plan}=await quoteEurcDirect({source,destination,amount:'1',wallet,recipient:wallet,speed},10n**18n);
    return {nativeFeeWei:plan.nativeFeeWei,nativePreFinalityFeeWei:plan.nativePreFinalityFeeWei,quoteHash:plan.quoteHash,quoteExpiryRaw:plan.quoteExpiryRaw,executionAuthorized:false};
   });
  }
 }
}
main().catch(e=>report.push({kind:'registry',status:'unavailable',details:String(e)})).finally(()=>{
 const json=JSON.stringify({executionAuthorized:false,report},(_,v)=>typeof v==='bigint'?v.toString():v,2);
 writeFileSync('eurc-direct-evidence.json',json);console.log(json);
 if(report.some(r=>r.status==='unavailable')||report.length!==7)process.exitCode=1;
});
