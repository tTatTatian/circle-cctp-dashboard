import {discoverUsdcProtocolFees} from '../src/protocol/usdcFeeDiscovery';
import {mainnetDirectBurnPlan,minimumFeeUnits} from '../src/protocol/mainnetV2Preflight';
import {probeConventionalRoute} from '../src/protocol/conventionalCctp';
async function main(){
 for(const [source,destination] of [[6,0],[0,6]]){
  const route=await probeConventionalRoute(source,destination);
  const fees=await discoverUsdcProtocolFees(source,destination,true);
  for(const speed of ['SLOW','FAST'] as const){
   const fee=speed==='FAST'?fees.fast:fees.standard;
   if('unavailable' in fee||fee.forwardFeeUnits===undefined)throw Error('Circle forwarding quote unavailable '+source+' '+speed);
   const amount=100000000n,protocol=minimumFeeUnits(amount,fee.minimumFeeBps);
   const cap=protocol+BigInt(fee.forwardFeeUnits);
   const plan=mainnetDirectBurnPlan(source,destination,'0x1111111111111111111111111111111111111111',amount,speed,cap,'forward');
   console.log(JSON.stringify({source,destination,speed,protocol:protocol.toString(),forward:fee.forwardFeeUnits,cap:cap.toString(),delivery:plan.expected.delivery,route,executionAuthorized:false}));
  }
 }
}
void main().catch(e=>{console.error(e instanceof Error?e.message:'Evidence unavailable');process.exitCode=1;});
