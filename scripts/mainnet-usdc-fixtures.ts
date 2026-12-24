import {keccak256,createPublicClient,http,parseAbiItem,type PublicClient,type Hex} from 'viem';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {pacedFetch} from '../src/protocol/cctpxDestinationRpc';
import {agreeFixtureObservations,isFixtureRpcUnavailable,findFinalizedBlockAtOrAfter,directUsdcFixtureIntent,inspectDirectUsdcFixtureSource,inspectDirectUsdcFixtureDestination} from '../src/protocol/mainnetUsdcFixture';
import {bindDirectUsdcIntent} from '../src/protocol/usdcV2Intent';
import {inspectSourceMessage} from '../src/protocol/sourceReceipt';
import {inspectHistoricalAttestation} from '../src/protocol/cctpxHistoricalAttestation';
const deposited=parseAbiItem('event DepositForBurn(address indexed burnToken,uint256 amount,address indexed depositor,bytes32 mintRecipient,uint32 destinationDomain,bytes32 destinationTokenMessenger,bytes32 destinationCaller,uint256 maxFee,uint32 indexed minFinalityThreshold,bytes hookData)');
const received=parseAbiItem('event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)');
const hex=(x:unknown):x is Hex=>typeof x==='string'&&/^0x(?:[0-9a-f]{2})+$/i.test(x);
const err=(e:unknown)=>e instanceof Error?e.message.split('\n')[0]:String(e);
const detail=(e:unknown)=>{const d=(e as {details?:unknown})?.details;return (typeof d==='string'?d:'').slice(0,300);};
// Public transaction hashes observed by stage 5.366 discovery; never a settlement assertion.
const pinnedEthereumBurns={SLOW:'0x2b14beba4aeac97ed5903b350322bdd37fdb3e67af5b1d963b8f3f8ca48b99ac',FAST:'0x6295d0cac0238d4ef4d80384c70473a14881a17a32f381123ee335224057dd6f'} as const;
const pinnedBaseFastBurn='0xc39a17a240141a0f5ef498dce78ff442f78c8ac5eedafa7a4462ab549befedab' as const;
const pinnedBaseStandardBurn='0x824c928d09eabbab00bafd70e4d55d50674ab3c287f17c6a24b6482ae75d1595' as const;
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
// Read-only call-trace diagnostics; never used as execution authorization.
async function inspectWrappedCalls(peer:PublicClient,hash:Hex,source:number,destination:number){
 const raw=await peer.request({method:'debug_traceTransaction',params:[hash,{tracer:'callTracer',timeout:'15s'}]} as never) as unknown;
 const stack:unknown[]=[raw];let visited=0;const candidates:Array<{from:string;to:string;input:Hex;value:string}>=[];
 while(stack.length){
  const item=stack.pop();if(!item||typeof item!=='object'||++visited>4096)throw Error('Invalid or oversized call trace');
  const f=item as {type?:string;from?:string;to?:string;input?:Hex;value?:string;error?:string;calls?:unknown[]};
  if(f.error)continue;
  if(f.type==='CALL'&&f.to?.toLowerCase()===documentedUsdcNetwork(source).tokenMessenger.toLowerCase()&&f.from&&hex(f.input)){
   try{directUsdcFixtureIntent({from:f.from,to:f.to,input:f.input,value:BigInt(f.value??'0x0')},source,destination,'FAST');candidates.push({from:f.from,to:f.to,input:f.input,value:f.value??'0x0'});}catch{}
  }
  if(Array.isArray(f.calls))stack.push(...f.calls);
 }
 return {visited,candidates,authorization:false};
}
async function attest(source:number,hash:Hex){
 const url=new URL('https://iris-api.circle.com/v2/messages/'+source);url.searchParams.set('transactionHash',hash);
 const r=await fetch(url,{signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});
 if(!r.ok)throw Error('Circle lookup HTTP '+r.status);
 const data=await r.json(),item=data?.messages?.[0];
 if(data?.messages?.length!==1||item.status!=='complete'||!hex(item.message)||!hex(item.attestation))throw Error('Unique complete Circle message unavailable');
 return {message:item.message as Hex,attestation:item.attestation as Hex};
}
async function fixture(source:number,destination:number,speed:'SLOW'|'FAST'){
 const src=documentedUsdcNetwork(source),dst=documentedUsdcNetwork(destination),ss=peers(source),ds=peers(destination);
 if(await ss[0].getChainId()!==src.chainId||await ds[0].getChainId()!==dst.chainId)throw Error('Discovery RPC chain mismatch');
 const [sourceHead,destHead]=await Promise.all([ss[0].getBlock({blockTag:'finalized'}),ds[0].getBlock({blockTag:'finalized'})]);
 const sourceSeconds=source===6?2n:12n;
 const end=sourceHead.number-3600n/sourceSeconds,span=1800n/sourceSeconds;
 let attempts=0,last='No matching direct finalized burn';
 const directFailures:Array<{sourceHash:Hex;destinationHash?:Hex;stage:string;reason:string;sourceVerified?:boolean;sourceUnavailable?:string[]}>=[];
 const rejectedCalldata:Record<string,number>=Object.create(null);
 const wrappedCandidates:Array<{hash:Hex;to:string|null;selector:string;reason:string;internalCalls?:unknown}>=[];
 // Bounded contiguous half-hour samples for the reverse route; retain older probes.
 const windowHours=source===6?[...Array.from({length:24},(_,i)=>1+i/2),16,24,36,48]:[1,1.5,2,4,8,24];
 const blocked=(reason:string)=>({source,destination,speed,blocked:reason,counts,windowHours,directFailures,rejectedCalldata,wrappedCandidates,executionAuthorized:false as const});
 const counts={windows:0,events:0,routeEvents:0,wrappedOrDifferentCalldata:0,directCandidates:0};
 const seen=new Set<Hex>();
 for(let window=source===0&&destination===6||source===6&&destination===0?-1:0;window<windowHours.length;window++){
  let hashes:Hex[];
  if(window===-1)hashes=[source===0?pinnedEthereumBurns[speed]:speed==='FAST'?pinnedBaseFastBurn:pinnedBaseStandardBurn];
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
    try{directUsdcFixtureIntent(tx,source,destination,speed);}catch(e){counts.wrappedOrDifferentCalldata++;const reason=err(e);rejectedCalldata[reason]=(rejectedCalldata[reason]??0)+1;if(wrappedCandidates.length<96)wrappedCandidates.push({hash:sourceHash,to:tx.to,selector:tx.input.slice(0,10),reason});if(sourceHash===pinnedBaseFastBurn){const internalCalls=await Promise.all(ss.map(async p=>{try{return await inspectWrappedCalls(p,sourceHash,source,destination);}catch(e){return {unavailable:err(e)};}}));let circleMessage:unknown;try{const a=await attest(source,sourceHash);const bindings=await Promise.all(internalCalls.map(async result=>{try{if(!('candidates' in result)||!result.candidates||result.candidates.length!==1)throw Error('Unique internal burn unavailable');const c=result.candidates[0];const tx={...c,value:BigInt(c.value)};const expected=directUsdcFixtureIntent(tx,source,destination,'FAST');const bound=bindDirectUsdcIntent(tx,a.message,expected);return {nonce:bound.nonce,feeExecuted:bound.feeExecuted.toString(),amount:expected.amount.toString(),authorization:false};}catch(e){return {unavailable:err(e)};}}));const receipts=await Promise.all(ss.map(async p=>{try{const r=await inspectSourceMessage(p,{chainId:src.chainId,hash:sourceHash,transmitter:src.messageTransmitter,attestedMessage:a.message});return {blockNumber:r.blockNumber.toString(),logIndex:r.logIndex};}catch(e){return {unavailable:err(e)};}}));let destinationDiscovery:unknown;try{const good=bindings.filter(b=>'nonce' in b);if(!good.length||good.some(b=>b.nonce!==good[0].nonce))throw Error('No consistent diagnostic nonce');const sourceReceipt=await ss[0].getTransactionReceipt({hash:sourceHash});const timestamp=(await ss[0].getBlock({blockNumber:sourceReceipt.blockNumber})).timestamp;let start=await findFinalizedBlockAtOrAfter(destHead.number,timestamp>120n?timestamp-120n:0n,async blockNumber=>(await ds[0].getBlock({blockNumber})).timestamp);let found:Hex|undefined;for(let i=0;i<48&&start<=destHead.number;i++){const stop=start+1999n<destHead.number?start+1999n:destHead.number;const logs=await ds[0].getLogs({address:dst.messageTransmitter,event:received,args:{nonce:good[0].nonce as Hex},fromBlock:start,toBlock:stop,strict:true});if(logs.length>1)throw Error('Ambiguous destination nonce');if(logs.length===1){found=logs[0].transactionHash;break;}start=stop+1n;}if(!found)throw Error('Wrapped destination nonce not located');const destinationHash=found;const trace=internalCalls.find(r=>'candidates' in r&&r.candidates?.length===1);if(!trace||!('candidates' in trace)||!trace.candidates)throw Error('Internal call unavailable');const c=trace.candidates[0],tx={...c,value:BigInt(c.value)};const expected=directUsdcFixtureIntent(tx,source,destination,'FAST');const bound=bindDirectUsdcIntent(tx,a.message,expected);const sourceObservation=await observe(source,ss,p=>inspectSourceMessage(p,{chainId:src.chainId,hash:sourceHash,transmitter:src.messageTransmitter,attestedMessage:a.message}));const sourceEvidence={expected,nonce:bound.nonce,feeExecuted:bound.feeExecuted,netAmount:expected.amount-bound.feeExecuted,blockHash:sourceReceipt.blockHash,blockNumber:sourceReceipt.blockNumber,logIndex:sourceObservation.evidence.logIndex,calldataHash:keccak256(c.input)};const destinationObservation=await observe(destination,ds,p=>inspectDirectUsdcFixtureDestination(p,{sourceEvidence,destinationHash,...a}));destinationDiscovery={hash:found,nonce:good[0].nonce,destinationObservation,authorization:false};}catch(e){destinationDiscovery={unavailable:err(e)};}circleMessage={message:a.message,attestation:a.attestation,bindings,receipts,destinationDiscovery,authorization:false};}catch(e){circleMessage={unavailable:err(e)};}Object.assign(wrappedCandidates[wrappedCandidates.length-1],{internalCalls,circleMessage});}continue;}
    counts.directCandidates++;
    stage='Circle attestation';
    const att=await attest(source,sourceHash);
    stage='independent source verification';
    const sourceObservation=await observe(source,ss,peer=>inspectDirectUsdcFixtureSource(peer,{source,destination,speed,sourceHash,message:att.message}));
    const sourceEvidence=sourceObservation.evidence;sourceVerified=true;sourceUnavailable=sourceObservation.unavailable;
    stage='destination nonce discovery';
    const timestamp=(await ss[0].getBlock({blockNumber:sourceEvidence.blockNumber})).timestamp;
    const readTimestamp=async(blockNumber:bigint)=>(await ds[0].getBlock({blockNumber})).timestamp;
    // Allow bounded cross-chain timestamp skew. Ethereum discovery uses wider indexed-log ranges.
    const chunk=destination===0?2000n:500n;
    const limit=destination===0?48:36;
    let start=await findFinalizedBlockAtOrAfter(destHead.number,timestamp>120n?timestamp-120n:0n,readTimestamp);
    for(let i=0;i<limit&&start<=destHead.number;i++){
     const stop=start+chunk-1n<destHead.number?start+chunk-1n:destHead.number;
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
    return {source,destination,speed,sourceHash,destinationHash,sourceEvidence,destinationEvidence,sourceUnavailable,destinationUnavailable:destinationObservation.unavailable,historical,counts,windowHours,directFailures,rejectedCalldata,wrappedCandidates,executionAuthorized:false};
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
