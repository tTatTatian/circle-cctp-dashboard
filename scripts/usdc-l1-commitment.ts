import {createPublicClient,http,parseAbi,encodeAbiParameters,type Hex,getAddress} from 'viem';
const factory=getAddress('0x43edB88C4B80fDD2AdFF2412A7BebF9dF42cB40e');
const registry=getAddress('0x909f6cf47ed12f010A796527f562bFc26C7F4E72');
const root='0xb1dd4f1cf45fb47b85dd43f31d474a05709d106d4b11df500888004d7ae6b92c' as const, height=74664300n;
const factoryAbi=parseAbi(['function games(uint32,bytes32,bytes) view returns (address,uint64)','function gameCount() view returns (uint256)','function gameAtIndex(uint256) view returns (uint32,uint64,address)']);
const registryAbi=parseAbi(['function respectedGameType() view returns (uint32)','function isGameClaimValid(address) view returns (bool)']);
const gameAbi=parseAbi(['function rootClaim() view returns (bytes32)','function l2BlockNumber() view returns (uint256)','function status() view returns (uint8)','function gameType() view returns (uint32)']);
const emit=(o:unknown)=>console.log(JSON.stringify(o,(_,v)=>typeof v==='bigint'?v.toString():v));
const reason=(e:unknown)=>e instanceof Error?e.message.split('\n')[0].slice(0,180):'unknown';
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
 const types=[...new Set([0,1,...(respected===null?[]:[respected])])];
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
 const latest=count>0n?await c.readContract({address:factory,abi:factoryAbi,functionName:'gameAtIndex',args:[count-1n],blockNumber}).catch(()=>null):null;
 if((await c.getBlock({blockNumber})).hash!==anchor.hash)throw Error('Anchor changed');
 emit({host,root,height,blockNumber,blockHash:anchor.hash,respected,gameCount:count,latest,candidates,consensusAuthenticated:false,l1CommitmentAuthenticated:false,authorization:false});
 }catch(e){emit({host,error:reason(e),authorization:false});}
 }
}
main().catch(()=>{process.exitCode=1;});
