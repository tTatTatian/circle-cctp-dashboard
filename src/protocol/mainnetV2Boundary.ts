import {classifyMainnetMintAttempt} from './mainnetMintAttempt';
import {pacedFetch} from './cctpxDestinationRpc';
import {createPublicClient,http,parseAbi,getAddress,serializeTransaction,decodeFunctionResult,type Hex,type EIP1193Provider} from 'viem';
import {createReviewedV2SubmissionBoundary,type V2SubmissionHooks,type ReviewedV2Tx} from './testnetSubmissionBoundary';
import {documentedUsdcNetwork} from './usdcEvmNetworks';
import {mainnetDirectBurnPlan,inspectMainnetV2Route} from './mainnetV2Preflight';
import {bindDirectUsdcCalldata,bindDirectUsdcIntent} from './usdcV2Intent';
import {inspectCanonicalSourceMessage} from './sourceReceipt';
import {inspectAttesters} from './attesterConfig';
import {verifyAttesterSignatures} from './attesterVerification';
import {TransferJournal,type JournalStorage} from './journal';
import type {ExecutionRoute} from './executionCapabilities';
const eq=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
const nonceAbi=parseAbi(['function usedNonces(bytes32) view returns (uint256)','function receiveMessage(bytes,bytes) returns (bool)']);
const hex=(x:unknown):x is Hex=>typeof x==='string'&&/^0x(?:[0-9a-f]{2})+$/i.test(x);
const key=(id:string)=>'circle-mainnet-burn-reservation:'+id;
function clients(domain:number){
 const n=documentedUsdcNetwork(domain);
 if(n.urls.length<2||new URL(n.urls[0]).hostname===new URL(n.urls[1]).hostname)throw Error('Two separate RPC endpoints required');
 return n.urls.slice(0,2).map(url=>createPublicClient({transport:http(url,{timeout:60000,retryCount:0,fetchFn:pacedFetch(url)})}));
}
export function createMainnetV2SubmissionBoundary(raw:EIP1193Provider,route:ExecutionRoute,review:{wallet:string;recipient:string;amount:bigint;maxFee:bigint},hooks:V2SubmissionHooks){
 if(route.asset!=='USDC'||route.protocol!=='CCTP_V2'||!eq(getAddress(review.wallet),getAddress(review.recipient))||!hooks.reserveBurn||!hooks.verifyMint)throw Error('Mainnet direct self-recipient route and mandatory proof hooks required');
 const src=documentedUsdcNetwork(route.source),dst=documentedUsdcNetwork(route.destination);
 const {expected}=mainnetDirectBurnPlan(route.source,route.destination,review.wallet,review.amount,route.speed,review.maxFee);
 return createReviewedV2SubmissionBoundary(raw,expected,{sourceChain:src.chainId,destinationChain:dst.chainId,destinationTransmitter:dst.messageTransmitter,maxFeeCap:review.maxFee,allowIncreaseAllowance:false},hooks);
}
export function mainnetV2JournalHooks(storage:JournalStorage,id:string,route:ExecutionRoute,review:{wallet:string;amount:bigint;maxFee:bigint}):V2SubmissionHooks{
 const journal=new TransferJournal(storage,'mainnet'),src=documentedUsdcNetwork(route.source),dst=documentedUsdcNetwork(route.destination);
 const {expected}=mainnetDirectBurnPlan(route.source,route.destination,review.wallet,review.amount,route.speed,review.maxFee);
 const snapshot=()=>storage.getItem('circle-mainnet-intent:'+id);
 const assertOutstanding=()=>{const r=journal.outstanding().find(r=>r.id===id);if(!r||!['submitted','recovery-required'].includes(r.state))throw Error('Mainnet journal not active');return r;};
 return {
  reserveBurn:async(tx,requestedNonce)=>{
   const record=assertOutstanding(),intent=snapshot();
   if(!intent||record.sourceTx||record.destinationTx||storage.getItem(key(id))!==null)throw Error('Burn already reserved');
   const {maxFee}=bindDirectUsdcCalldata(tx,expected);
   if(maxFee>review.maxFee)throw Error('Fee cap exceeded');
   const preflight=await inspectMainnetV2Route(route.source,route.destination,review.amount,review.wallet);
   const speed=preflight.results.find(r=>r.speed===route.speed);
   if(!speed||'unavailable' in speed||speed.maxFee>maxFee||!('gasAffordable' in speed)||speed.gasAffordable!==true||!('reads' in speed)||!speed.reads?.every(x=>'gas' in x&&typeof x.gas==='bigint'&&x.gas>0n))throw Error('Current exact burn simulation, fee, balance or total gas affordability unavailable');
   const peers=clients(src.domain);
   const blocks=await Promise.all(peers.map(async c=>{if(await c.getChainId()!==src.chainId)throw Error('Source RPC mismatch');return c.getBlock({blockTag:'finalized'});}));
   const anchor=blocks[0].number<blocks[1].number?blocks[0].number:blocks[1].number;
   const observations=await Promise.all(peers.map(async c=>{
    const [b,pending,latest]=await Promise.all([c.getBlock({blockNumber:anchor}),c.getTransactionCount({address:getAddress(tx.from),blockTag:'pending'}),c.getTransactionCount({address:getAddress(tx.from),blockTag:'latest'})]);
    if(!hex(b.hash)||b.hash.length!==66||pending<latest||!Number.isSafeInteger(pending))throw Error('Invalid source reservation state');
    // Simulate the precise requested calldata, not merely a fee-equivalent plan.
    await c.estimateGas({account:getAddress(tx.from),to:getAddress(tx.to),data:tx.input,value:0n});
    return {hash:b.hash,nonce:pending};
   }));
   if(observations[0].hash!==observations[1].hash||observations[0].nonce!==observations[1].nonce||requestedNonce!==undefined&&(typeof requestedNonce!=='string'||!/^0x[0-9a-f]+$/i.test(requestedNonce)||BigInt(requestedNonce)!==BigInt(observations[0].nonce)))throw Error('Source nonce or finalized anchor disagreement');
   if(snapshot()!==intent||JSON.stringify(assertOutstanding())!==JSON.stringify(record)||storage.getItem(key(id))!==null)throw Error('Source reservation changed');
   storage.setItem(key(id),JSON.stringify({version:1,wallet:tx.from,target:tx.to,data:tx.input,nonce:observations[0].nonce,anchor:anchor.toString(),anchorHash:observations[0].hash,intent}));
  },
  attestation:async hash=>{
   const url=new URL('https://iris-api.circle.com/v2/messages/'+src.domain);url.searchParams.set('transactionHash',hash);
   const response=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error('Circle attestation lookup failed');
   const data=await response.json(),item=data?.messages?.[0];
   if(!Array.isArray(data.messages)||data.messages.length!==1||item.status!=='complete'||!hex(item.message)||!hex(item.attestation))throw Error('Unique complete Circle attestation required');
   return {message:item.message,attestation:item.attestation};
  },
  verifyMint:async(tx,sourceHash,message,attestation,nonce)=>{
   const record=assertOutstanding(),intent=snapshot(),raw=storage.getItem(key(id)),reservation=JSON.parse(raw??'null');
   if(!record.sourceTx||!eq(record.sourceTx,sourceHash)||record.destinationTx||!reservation||reservation.intent!==intent)throw Error('Original source reservation or hash unavailable');
   const sourceProofs=await Promise.all(clients(src.domain).map(async c=>{
    const [original,receipt,anchor]=await Promise.all([c.getTransaction({hash:sourceHash}),c.getTransactionReceipt({hash:sourceHash}),c.getBlock({blockNumber:BigInt(reservation.anchor)})]);
    if(!eq(original.hash,sourceHash)||original.blockNumber!==receipt.blockNumber||original.blockHash!==receipt.blockHash||receipt.blockNumber<=BigInt(reservation.anchor)||!eq(anchor.hash,reservation.anchorHash)||!eq(original.input,reservation.data)||original.value!==0n||!Number.isSafeInteger(reservation.nonce)||original.nonce!==reservation.nonce||!eq(original.from,reservation.wallet)||!original.to||!eq(original.to,reservation.target))throw Error('Source reservation mismatch');
    const bound=bindDirectUsdcIntent(original,message,expected);
    if(bound.maxFee>review.maxFee||!eq(bound.nonce,nonce))throw Error('Attested fee or nonce differs');
    const proof=await inspectCanonicalSourceMessage(c,{chainId:src.chainId,hash:sourceHash,transmitter:src.messageTransmitter,attestedMessage:message});
    if(proof.blockNumber!==receipt.blockNumber||route.speed==='SLOW'&&!proof.finalityVerified)throw Error('Source finality not established');
    return {blockHash:receipt.blockHash,blockNumber:receipt.blockNumber.toString(),logIndex:proof.logIndex};
   }));
   if(JSON.stringify(sourceProofs[0])!==JSON.stringify(sourceProofs[1]))throw Error('Source RPC observations disagree');
   const destProofs=await Promise.all(clients(dst.domain).map(async c=>{
    const config=await inspectAttesters(c,dst.messageTransmitter,dst.chainId);
    const signatures=await verifyAttesterSignatures(message,attestation,config.enabled,config.threshold);
    if(await c.getChainId()!==dst.chainId)throw Error('Destination RPC mismatch');
    const finalized=await c.getBlock({blockTag:'finalized'});
    const [finalizedNonce,latestNonce,pendingNonce]=await Promise.all([
     c.readContract({address:dst.messageTransmitter,abi:nonceAbi,functionName:'usedNonces',args:[nonce as Hex],blockNumber:finalized.number}),
     c.readContract({address:dst.messageTransmitter,abi:nonceAbi,functionName:'usedNonces',args:[nonce as Hex],blockTag:'latest'}),
     c.readContract({address:dst.messageTransmitter,abi:nonceAbi,functionName:'usedNonces',args:[nonce as Hex],blockTag:'pending'})
    ]);
    if(finalizedNonce!==0n||latestNonce!==0n||pendingNonce!==0n||(await c.getBlock({blockNumber:finalized.number})).hash!==finalized.hash)throw Error('Destination nonce consumed or canonical evidence changed');
    const result=await c.call({account:getAddress(tx.from),to:getAddress(tx.to),data:tx.input,value:0n});
    if(!result.data||decodeFunctionResult({abi:nonceAbi,functionName:'receiveMessage',data:result.data})!==true)throw Error('Destination mint simulation failed');
    const account=getAddress(tx.from),target=getAddress(tx.to);
    const [gas,fees,balance]=await Promise.all([c.estimateGas({account,to:target,data:tx.input,value:0n}),c.estimateFeesPerGas(),c.getBalance({address:account})]);
    if(gas<=0n||fees.maxFeePerGas===undefined||fees.maxFeePerGas<=0n)throw Error('Destination gas estimate unavailable');
    let total=gas*fees.maxFeePerGas;
    if(dst.domain===6){
     const nonce=await c.getTransactionCount({address:account,blockTag:'pending'});
     const envelope=serializeTransaction({type:'eip1559',chainId:dst.chainId,nonce,to:target,data:tx.input,value:0n,gas,maxFeePerGas:fees.maxFeePerGas,maxPriorityFeePerGas:fees.maxPriorityFeePerGas??0n});
     const oracle={address:'0x420000000000000000000000000000000000000F',abi:parseAbi(['function getL1Fee(bytes) view returns (uint256)','function getOperatorFee(uint256) view returns (uint256)'])} as const;
     const [l1,operator]=await Promise.all([c.readContract({...oracle,functionName:'getL1Fee',args:[envelope]}),c.readContract({...oracle,functionName:'getOperatorFee',args:[gas]})]);total+=l1+operator;
    }
    if(balance<total)throw Error('Destination wallet cannot afford estimated total gas');
    return {threshold:config.threshold,enabled:[...config.enabled].sort(),signatures};
   }));
   if(JSON.stringify(destProofs[0])!==JSON.stringify(destProofs[1])||snapshot()!==intent||storage.getItem(key(id))!==raw||JSON.stringify(assertOutstanding())!==JSON.stringify(record))throw Error('Mint proof or journal observations changed');
  },
  reserveMint:nonce=>{
   const r=assertOutstanding(),k='circle-mainnet-mint-attempt:'+id;
   const classification=classifyMainnetMintAttempt(storage.getItem(k),nonce);
   if(!r.sourceTx||r.destinationTx||classification!=='absent')throw Error(classification==='rejected'?'Explicit rejection recorded; authenticated recovery authorization required':'Destination request already reserved or invalid');
   const attempt=crypto.randomUUID();
   const raw=JSON.stringify({state:'reserved',nonce:nonce.toLowerCase(),attempt,startedAt:Date.now()});
   storage.setItem(k,raw);
   return ()=>{if(storage.getItem(k)!==raw)throw Error('Mint reservation changed');storage.setItem(k,JSON.stringify({state:'rejected',nonce:nonce.toLowerCase(),attempt,rejectedAt:Date.now()}));};
  },
  record:(side,hash)=>{journal.recordHash(id,side,hash);}
 };
}
