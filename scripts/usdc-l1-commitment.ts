import {createPublicClient,http,parseAbi,encodeAbiParameters,type Hex,getAddress,toHex} from 'viem';
import {reconstructHeader} from '../src/protocol/blockCommitmentEvidence';
import {verifyStateWitness} from '../src/protocol/stateWitness';
import {baseOutputRoot} from '../src/protocol/crossLayerAnchors';
const factory=getAddress('0x43edB88C4B80fDD2AdFF2412A7BebF9dF42cB40e');
const registry=getAddress('0x909f6cf47ed12f010A796527f562bFc26C7F4E72');
const root='0xb1dd4f1cf45fb47b85dd43f31d474a05709d106d4b11df500888004d7ae6b92c' as const, height=74664300n;
const factoryAbi=parseAbi(['function games(uint32,bytes32,bytes) view returns (address,uint64)','function gameCount() view returns (uint256)','function gameAtIndex(uint256) view returns (uint32,uint64,address)']);
const registryAbi=parseAbi(['function respectedGameType() view returns (uint32)','function isGameClaimValid(address) view returns (bool)']);
const gameAbi=parseAbi(['function rootClaim() view returns (bytes32)','function l2BlockNumber() view returns (uint256)','function status() view returns (uint8)','function gameType() view returns (uint32)','function l2SequenceNumber() view returns (uint256)','function startingBlockNumber() view returns (uint256)','function intermediateOutputRootsCount() view returns (uint256)','function intermediateOutputRoot(uint256) view returns (bytes32)','function extraData() view returns (bytes)','function proofCount() view returns (uint256)']);
const emit=(o:unknown)=>console.log(JSON.stringify(o,(_,v)=>typeof v==='bigint'?v.toString():v));
const reason=(e:unknown)=>e instanceof Error?e.message.split('\n')[0].slice(0,180):'unknown';
const targetHash='0xbca58da54b4756753b5055d3483b1f7489a0290e48e01dc2296211546685eb4c' as const;
const passer='0x4200000000000000000000000000000000000016' as const;
const base=createPublicClient({transport:http('https://base.drpc.org',{timeout:20000,retryCount:0})});
async function coverBaseCheckpoint(checkpoint:bigint,claim:Hex){
 if(checkpoint<height||checkpoint-height>128n)throw Error('Checkpoint ancestry exceeds bounded 128-block probe');
 const request=(method:string,params:unknown[])=>base.request({method,params} as never) as Promise<Record<string,unknown>>;
 if(await base.getChainId()!==8453)throw Error('Wrong Base chain');
 const block=await request('eth_getBlockByNumber',[toHex(checkpoint),false]);
 const header=reconstructHeader(block);
 if(header.height!==checkpoint)throw Error('Wrong checkpoint block');
 const proof=await base.getProof({address:passer,storageKeys:[],blockNumber:checkpoint});
 const account=verifyStateWitness(header.stateRoot,passer,[],proof),computed=baseOutputRoot(block,account.storageRoot);
 if(computed.outputRoot.toLowerCase()!==claim.toLowerCase())throw Error('Intermediate output root mismatch');
 let current=header;
 while(current.height>height){const parent=reconstructHeader(await request('eth_getBlockByHash',[current.parentHash,false]));if(parent.hash!==current.parentHash||parent.height+1n!==current.height)throw Error('Broken Base ancestry');current=parent;}
 if(current.hash!==targetHash)throw Error('Historical target not ancestor of checkpoint');
 return {checkpoint:String(checkpoint),checkpointHash:header.hash,checkpointRoot:computed.outputRoot,ancestryVerified:true,accountWitnessVerified:true,authorization:false};
}
async function main(){
 for(const url of ['https://ethereum-rpc.publicnode.com','https://eth.drpc.org','https://mainnet.gateway.tenderly.co']){
 const host=new URL(url).hostname,c=createPublicClient({transport:http(url,{timeout:20000,retryCount:0})});
 try{
 if(await c.getChainId()!==1)throw Error('Wrong chain');
 const anchor=await c.getBlock({blockTag:'finalized'}),blockNumber=anchor.number;
 const factoryCode=await c.getBytecode({address:factory,blockNumber}),registryCode=await c.getBytecode({address:registry,blockNumber});
 if(!factoryCode||!registryCode)throw Error('Documented L1 contracts missing');
 const respected=await c.readContract({address:registry,abi:registryAbi,functionName:'respectedGameType',blockNumber}).catch(()=>null);
 const count=await c.readContract({address:factory,abi:factoryAbi,functionName:'gameCount',blockNumber});
 const types=[0,1]; // Legacy extraData format only; type 621 uses range-specific extraData.
 const extra=encodeAbiParameters([{type:'uint256'}],[height]);
 const candidates=[];
 for(const type of types){
  try{
   const [game,createdAt]=await c.readContract({address:factory,abi:factoryAbi,functionName:'games',args:[type,root,extra],blockNumber});
   if(BigInt(game)===0n){candidates.push({type,found:false});continue;}
   const [claim,number,status,actualType,claimValid]=await Promise.all([
    c.readContract({address:game,abi:gameAbi,functionName:'rootClaim',blockNumber}),
    c.readContract({address:game,abi:gameAbi,functionName:'l2BlockNumber',blockNumber}),
    c.readContract({address:game,abi:gameAbi,functionName:'status',blockNumber}),
    c.readContract({address:game,abi:gameAbi,functionName:'gameType',blockNumber}),
    c.readContract({address:registry,abi:registryAbi,functionName:'isGameClaimValid',args:[game],blockNumber}).catch(()=>null)
   ]);
   if(claim.toLowerCase()!==root||number!==height||actualType!==type)throw Error('Game claim mismatch');
   candidates.push({type,found:true,game,createdAt,status,registryReportedValid:claimValid,exactClaimMatched:true});
  }catch(e){candidates.push({type,error:reason(e)});}
 }
 const covering=[];
 if(respected===621){
  // Bounded reverse discovery; game indices need not be monotonically ordered by height.
  for(let offset=0n;offset<64n&&offset<count&&covering.length<2;offset+=8n){
   const indexes=Array.from({length:Number((count-offset)<8n?count-offset:8n)},(_,i)=>count-1n-offset-BigInt(i));
   const games=await Promise.all(indexes.map(async index=>{
    try{const [type,createdAt,game]=await c.readContract({address:factory,abi:factoryAbi,functionName:'gameAtIndex',args:[index],blockNumber});
     if(type!==621)return null;
     const [start,end]=await Promise.all([c.readContract({address:game,abi:gameAbi,functionName:'startingBlockNumber',blockNumber}),c.readContract({address:game,abi:gameAbi,functionName:'l2SequenceNumber',blockNumber})]);
     return start<=height&&height<=end?{game,type,createdAt,start,end,index}:null;
    }catch{return null;}
   }));
   for(const row of games.filter(x=>x!==null)){
    try{
     const game=row.game;
     const [claim,extraData,status,claimValid,n,proofCount]=await Promise.all([
      c.readContract({address:game,abi:gameAbi,functionName:'rootClaim',blockNumber}),
      c.readContract({address:game,abi:gameAbi,functionName:'extraData',blockNumber}),
      c.readContract({address:game,abi:gameAbi,functionName:'status',blockNumber}),
      c.readContract({address:registry,abi:registryAbi,functionName:'isGameClaimValid',args:[game],blockNumber}).catch(()=>null),
      c.readContract({address:game,abi:gameAbi,functionName:'intermediateOutputRootsCount',blockNumber}),
      c.readContract({address:game,abi:gameAbi,functionName:'proofCount',blockNumber}).catch(()=>null)
     ]);
     const [registered]=await c.readContract({address:factory,abi:factoryAbi,functionName:'games',args:[621,claim,extraData],blockNumber});
     if(registered.toLowerCase()!==game.toLowerCase()||n===0n||row.end<=row.start||(row.end-row.start)%n!==0n)throw Error('Unregistered or malformed range game');
     const interval=(row.end-row.start)/n;
     const i=height===row.start?0n:((height-row.start+interval-1n)/interval)-1n;
     const checkpoint=row.start+(i+1n)*interval;
     const checkpointClaim=await c.readContract({address:game,abi:gameAbi,functionName:'intermediateOutputRoot',args:[i],blockNumber});
     if(checkpoint===row.end&&checkpointClaim.toLowerCase()!==claim.toLowerCase())throw Error('Ending root mismatch');
     let binding:unknown;try{binding=await coverBaseCheckpoint(checkpoint,checkpointClaim);}catch(e){binding={error:reason(e)};}
     covering.push({...row,status,registryReportedValid:claimValid,proofCount,interval,checkpoint,checkpointClaim,binding,consensusAuthenticated:false,authorization:false});
    }catch(e){covering.push({...row,error:reason(e)});}
   }
  }
 }
 const latest=count>0n?await c.readContract({address:factory,abi:factoryAbi,functionName:'gameAtIndex',args:[count-1n],blockNumber}).catch(()=>null):null;
 if((await c.getBlock({blockNumber})).hash!==anchor.hash)throw Error('Anchor changed');
 emit({host,root,height,blockNumber,blockHash:anchor.hash,respected,gameCount:count,latest,candidates,covering,coveringDiscoveryLimit:64,consensusAuthenticated:false,l1CommitmentAuthenticated:false,authorization:false});
 }catch(e){emit({host,error:reason(e),authorization:false});}
 }
}
main().catch(()=>{process.exitCode=1;});
