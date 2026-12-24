import {probeConventionalRoute,probeRecoveryRoute} from '../src/protocol/conventionalCctp';
async function main(){
 for(const [source,destination] of [[6,0],[0,6]]){
  const report=await probeConventionalRoute(source,destination);
  console.log(JSON.stringify(report));
 }
 const domains=[0,1,2,3,6,7];
 const failures:string[]=[];
 for(const source of domains)for(const destination of domains){
  if(source===destination)continue;
  try{console.log(JSON.stringify(await probeRecoveryRoute(source,destination)));}
  catch(e){const reason=e instanceof Error?e.message:String(e);failures.push(source+' -> '+destination+': '+reason);console.error(failures[failures.length-1]);}
 }
 if(failures.length)throw Error('Recovery route checks failed: '+failures.join('; '));
}
void main().catch(e=>{console.error(e);process.exitCode=1;});
