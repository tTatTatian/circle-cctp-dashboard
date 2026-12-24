import {createPublicClient,http,parseAbiItem,type PublicClient,type Hex} from 'viem';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {pacedFetch} from '../src/protocol/cctpxDestinationRpc';
import {agreeFixtureObservations,isFixtureRpcUnavailable,directUsdcFixtureIntent,inspectDirectUsdcFixtureSource,inspectDirectUsdcFixtureDestination} from '../src/protocol/mainnetUsdcFixture';
import {inspectHistoricalAttestation} from '../src/protocol/cctpxHistoricalAttestation';
const deposited=parseAbiItem('event DepositForBurn(address indexed burnToken,uint256 amount,address indexed depositor,bytes32 mintRecipient,uint32 destinationDomain,bytes32 destinationTokenMessenger,bytes32 destinationCaller,uint256 maxFee,uint32 indexed minFinalityThreshold,bytes hookData)');
const received=parseAbiItem('event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)');
const hex=(x:unknown):x is Hex=>typeof x==='string'&&/^0x(?:[0-9a-f]{2})+$/i.test(x);
const err=(e:unknown)=>e instanceof Error?e.message.split('\n')[0]:String(e);
const detail=(e:unknown)=>{const d=(e as {details?:unknown})?.details;return (typeof d==='string'?d:'').slice(0,300);};
// Public transaction hashes observed by stage 5.366 discovery; never a settlement assertion.
const pinnedEthereumBurns={SLOW:'0x476d4632c92ac4c3a1a72ce80e40ff97d21455976de3be3822e2770f10799196',FAST:'0x6295d0cac0238d4ef4d80384c70473a14881a17a32f381123ee335224057dd6f'} as const;
function peers(domain:number){
 const n=documentedUsdcNetwork(domain);
 return n.urls.slice(0,3).map(url=>createPublicClient({transport:http(url,{timeout:60000,retryCount:0,fetchFn:pacedFetch(url)})}));
}
// Require agreement of at least two independent full observations. Any
// rejected peer remains a blocker unless it explicitly lacks transport or
// historical-state availability; a contradictory observation never counts.
async function observe<T>(domain:number,clients:PublicClient[],inspect:(p:PublicClient)=>Promise<T>){
 const urls=documentedUsdcNetwork(domain).urls;
 const settled=await Promise.allSettled(clients.map(inspect));
 const good:T[]=[],failures:string[]=[];
 let hardFailure=false;
 for(let i=0;i<settled.length;i++){
  const result=settled[i];
  if(result.status==='fulfilled'){good.push(result.value);continue;}
  const reason=err(result.reason),details=detail(result.reason);
  const unavailable=isFixtureRpcUnavailable(reason,details);
  failures.push(new URL(urls[i]).hostname+': '+reason+(details?' ('+details+')':''));
  if(!unavailable)hardFailure=true;
 }
 if(hardFailure||good.length<2)throw Error('Independent observations: '+good.length+' verified; '+failures.join('; '));
 const first=good[0];for(const other of good.slice(1))agreeFixtureObservations(first,other);
 return {evidence:first,unavailable:failures};
}
async function attest(source:number,hash:Hex){
 const url=new URL('https://iris-api.circle.com/v2/messages/'+source);url.searchParams.set('transactionHash',hash);
 const r=await fetch(url,{signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});
 if(!r.ok)throw Error('Circle lookup HTTP '+r.status);
 const data=await r.json(),item=data?.messages?.[0];
 if(data?.messages?.length!==1||item.status!=='complete'||!hex(item.message)||!hex(item.attestation))throw Error('Unique complete Circle message unavailable');
 return {message:item.message as Hex,attestation:item.attestation as Hex};
}
// Locate the first destination block at/after source time using bounded binary
// search. All queried blocks are at or before the finalized upper bound.
async function findTime(peer:PublicClient,head:bigint,timestamp:bigint,secondsPerBlock:bigint){
 const latest=await peer.getBlock({blockNumber:head});
 if(latest.timestamp<timestamp)throw Error('Destination finalized head predates source');
 const estimated=(latest.timestamp-timestamp)/secondsPerBlock;
 let lo=head>estimated*2n+500n?head-estimated*2n-500n:0n,hi=head;
 if((await peer.getBlock({blockNumber:lo})).timestamp>timestamp)throw Error('Destination time search window insufficient');
 for(let i=0;i<24&&lo<hi;i++){const mid=(lo+hi)/2n;const b=await peer.getBlock({blockNumber:mid});if(b.timestamp<timestamp)lo=mid+1n;else hi=mid;}
 if(lo!==hi)throw Error('Destination time search incomplete');
 return lo;
}
async function fixture(source:number,destination:number,speed:'SLOW'|'FAST'){
 const src=documentedUsdcNetwork(source),dst=documentedUsdcNetwork(destination),ss=peers(source),ds=peers(destination);
 if(await ss[0].getChainId()!==src.chainId||await ds[0].getChainId()!==dst.chainId)throw Error('Discovery RPC chain mismatch');
 const [sourceHead,destHead]=await Promise.all([ss[0].getBlock({blockTag:'finalized'}),ds[0].getBlock({blockTag:'finalized'})]);
 const sourceSeconds=source===6?2n:12n,destinationSeconds=destination===6?2n:12n;
 const end=sourceHead.number-3600n/sourceSeconds,span=1800n/sourceSeconds;
 let attempts=0,last='No matching direct finalized burn';
 const directFailures:Array<{sourceHash:Hex;destinationHash?:Hex;stage:string;reason:string;sourceVerified?:boolean;sourceUnavailable?:string[]}>=[];
 const rejectedCalldata:Record<string,number>=Object.create(null);
 const windowHours=[1,1.5,2,4,8,24];
 const blocked=(reason:string)=>({source,destination,speed,blocked:reason,counts,windowHours,directFailures,rejectedCalldata,executionAuthorized:false as const});
 const counts={windows:0,events:0,routeEvents:0,wrappedOrDifferentCalldata:0,directCandidates:0};
 const seen=new Set<Hex>();
 for(let window=source===0&&destination===6?-1:0;window<6;window++){
  let hashes:Hex[];
  if(window===-1)hashes=[pinnedEthereumBurns[speed]];
  else{
  const toBlock=end-BigInt((windowHours[window]-1)*2)*span,fromBlock=toBlock-span+1n;
  const logs=await ss[0].getLogs({address:src.tokenMessenger,event:deposited,args:{burnToken:src.token,minFinalityThreshold:speed==='FAST'?1000:2000},fromBlock,toBlock,strict:true});
  counts.windows++;counts.events+=logs.length;
  const routeLogs=logs.filter(x=>x.args.destinationDomain===destination&&x.args.hookData==='0x'&&BigInt(x.args.destinationCaller)===0n);
  counts.routeEvents+=routeLogs.length;
  hashes=routeLogs.slice(0,24).map(log=>log.transactionHash);
  }
  for(const sourceHash of hashes){
   if(seen.has(sourceHash))continue;
   seen.add(sourceHash);
   if(++attempts>96)return blocked('Discovery candidate bound exceeded: '+last);
   let destinationHash:Hex|undefined,stage='source transaction',sourceVerified=false,sourceUnavailable:string[]=[];
   try{
    const tx=await ss[0].getTransaction({hash:sourceHash});
    try{directUsdcFixtureIntent(tx,source,destination,speed);}catch(e){counts.wrappedOrDifferentCalldata++;const reason=err(e);rejectedCalldata[reason]=(rejectedCalldata[reason]??0)+1;continue;}
    counts.directCandidates++;
    stage='Circle attestation';
    const att=await attest(source,sourceHash);
    stage='independent source verification';
    const sourceObservation=await observe(source,ss,peer=>inspectDirectUsdcFixtureSource(peer,{source,destination,speed,sourceHash,message:att.message}));
    const sourceEvidence=sourceObservation.evidence;sourceVerified=true;sourceUnavailable=sourceObservation.unavailable;
    stage='destination nonce discovery';
    const timestamp=(await ss[0].getBlock({blockNumber:sourceEvidence.blockNumber})).timestamp;
    let start=await findTime(ds[0],destHead.number,timestamp,destinationSeconds);
    for(let i=0;i<12&&start<=destHead.number;i++){
     const stop=start+499n<destHead.number?start+499n:destHead.number;
     const m=await ds[0].getLogs({address:dst.messageTransmitter,event:received,args:{nonce:sourceEvidence.nonce as Hex},fromBlock:start,toBlock:stop,strict:true});
     if(m.length>1)throw Error('Ambiguous destination nonce');
     if(m.length===1){destinationHash=m[0].transactionHash;break;}
     start=stop+1n;
    }
    if(!destinationHash)throw Error('Destination nonce not located in bounded finalized window');
    stage='independent destination verification';
    const input={sourceEvidence,destinationHash,...att};
    const destinationObservation=await observe(destination,ds,peer=>inspectDirectUsdcFixtureDestination(peer,input));
    const destinationEvidence=destinationObservation.evidence;
    // The historical trace blocker is deliberately reported separately; a
    // normal finalized receipt and signature check do not prove exact prestate.
    const historical=await Promise.all(ds.map(async peer=>{try{const p=await inspectHistoricalAttestation(peer,{hash:destinationHash!,chainId:dst.chainId,domain:destination,...att});return {trace:p.traceEvidence.status,configuration:p.configurationPrestate.status,nonceStorage:p.nonceStorage.status};}catch(e){return {unavailable:err(e)};}}));
    return {source,destination,speed,sourceHash,destinationHash,sourceEvidence,destinationEvidence,sourceUnavailable,destinationUnavailable:destinationObservation.unavailable,historical,counts,windowHours,directFailures,rejectedCalldata,executionAuthorized:false};
   }catch(e){last=err(e);directFailures.push({sourceHash,destinationHash,stage,reason:last,sourceVerified,sourceUnavailable});}
  }
 }
 return blocked(last);
}
async function main(){
 const results=[];
 const sourceArg=Number(process.argv[2]),destinationArg=Number(process.argv[3]),speedArg=process.argv[4];
 if(![0,6].includes(sourceArg)||![0,6].includes(destinationArg)||sourceArg===destinationArg||speedArg!=='SLOW'&&speedArg!=='FAST')throw Error('Provide one fixture route and speed');
 for(const [source,destination] of [[sourceArg,destinationArg]])for(const speed of [speedArg]){
  try{results.push(await fixture(source,destination,speed));}
  catch(e){results.push({source,destination,speed,blocked:err(e),executionAuthorized:false});}
 }
 console.log(JSON.stringify({version:1,results},(_,v)=>typeof v==='bigint'?v.toString():v,2));
}
main().catch(e=>{console.error(err(e));process.exitCode=1;});
