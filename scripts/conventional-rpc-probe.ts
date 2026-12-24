import {probeConventionalRoute} from '../src/protocol/conventionalCctp';
async function main(){
 for(const [source,destination] of [[6,0],[0,6]]){
  const report=await probeConventionalRoute(source,destination);
  console.log(JSON.stringify(report));
 }
}
void main().catch(e=>{console.error(e);process.exitCode=1;});
