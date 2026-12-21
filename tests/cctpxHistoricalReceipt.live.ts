import {recoverCctpxAttestationSigners} from '../src/protocol/cctpxAttestationSignatures';
import {destinationReceiptClients} from '../src/protocol/cctpxDestinationRpc';
import {inspectCctpxDestinationReceipt} from '../src/protocol/cctpxDestinationReceipt';
import {decodeFunctionData,parseAbi,getAddress,keccak256,encodeAbiParameters,type Hex} from 'viem';
import {decodeCctpxMessageBody} from '../src/protocol/cctpxMessage';
import {mainnetEurcTokenId} from '../src/protocol/cctpxRegistry';
import {inspectEurcDestination} from '../src/protocol/cctpxDestinationEvidence';
import {inspectSourceMessage} from '../src/protocol/sourceReceipt';
import {inspectHistoricalAttestation} from '../src/protocol/cctpxHistoricalAttestation';
import {inspectCctpxAttestation} from '../src/protocol/cctpxAttestationEvidence';
function summarizeTrace(result:unknown,address:string,nonce:Hex){
 const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 if(!object(result)||!object(result.pre)||!object(result.post))return {available:true,shapeValid:false,configurationVerified:false};
 const sides=[result.pre,result.post];
 const valid=sides.every(side=>Object.entries(side).every(([key,value])=>/^0x[0-9a-f]{40}$/i.test(key)&&object(value)&&(!('storage' in value)||(object(value.storage)&&Object.entries(value.storage).every(([slot,word])=>/^0x[0-9a-f]{64}$/i.test(slot)&&typeof word==='string'&&/^0x[0-9a-f]{64}$/i.test(word))))));
 const accounts=sides.map(side=>Object.entries(side).find(([key])=>key.toLowerCase()===address.toLowerCase())?.[1]);
 const slots=accounts.flatMap(account=>object(account)&&object(account.storage)?Object.keys(account.storage):[]);
 const candidateMappingSlots=Array.from({length:256},(_,i)=>i).filter(i=>slots.some(slot=>slot.toLowerCase()===keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[nonce,BigInt(i)])).toLowerCase()));
 const nonceSlot=keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[nonce,29n]));
 const nonceWords=accounts.map(account=>object(account)&&object(account.storage)?Object.entries(account.storage).find(([key])=>key.toLowerCase()===nonceSlot.toLowerCase())?.[1]??null:null);
 return {nonceSlot,nonceWords,candidateMappingSlots,available:true,shapeValid:valid,accountCounts:sides.map(side=>Object.keys(side).length),transmitterPresent:accounts.map(Boolean),transmitterStorageSlots:accounts.map(account=>object(account)&&object(account.storage)?Object.keys(account.storage):[]),configurationVerified:false};
}
const transmitter=getAddress('0x81d40f21f12a8f0e3252bccb954d722d4c464b64');
const sourceHashes:Hex[]=['0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6','0x1f55542d8e73f30e9084528b17a80bb5f3175ad8001045fdb9778ee759712d59'];
const ethereumEurc=getAddress('0x1abaea1f7c830bd89acc67ec4af516284b1bc33c');
const abi=parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']);
const hashes:Hex[]=['0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944','0xcc68c8de0d31b43dc5b0e512b2ca59dd9e656e1845323e8989aa0f0e1b09801a'];
async function main(){
 const {chainId,clients}=destinationReceiptClients(0);
 for(const hash of hashes){
 const results=await Promise.allSettled(clients.map(client=>inspectCctpxDestinationReceipt(client,{hash,chainId})));
 const messageObservations=await Promise.allSettled(clients.map(async client=>{
 const receipt=await inspectCctpxDestinationReceipt(client,{hash,chainId});
 const tx=await client.getTransaction({hash});
 if(tx.blockHash!==receipt.blockHash||tx.to?.toLowerCase()!=='0x81d40f21f12a8f0e3252bccb954d722d4c464b64')throw Error('Unexpected transmitter or block');
 const {args:[message,attestation]}=decodeFunctionData({abi,data:tx.input});
 if(message.slice(2,26)!=='000000010000000600000000')throw Error('Unexpected message header');
 const body=decodeCctpxMessageBody(('0x'+message.slice(298)) as Hex);
 if(body.tokenId.toLowerCase()!==mainnetEurcTokenId.toLowerCase())throw Error('Unexpected token');
 const delivery=body.feeExecuted===0n&&body.expirationBlock===0n?await inspectEurcDestination(client,{chainId,hash,token:ethereumEurc,recipient:body.destinationAddress,expectedAmount:body.amount}).then(d=>({status:'observed',matched:d.tokenDeliveryMatched,finalized:d.finalityVerified,blockMatched:d.blockHash===receipt.blockHash}),e=>({status:'unresolved',error:String(e)})):{status:'unsupported-fee-or-expiration'};
 const sourceClients=destinationReceiptClients(6);
 const sourceBinding=await Promise.allSettled(sourceClients.clients.map(async sourceClient=>{const e=await inspectSourceMessage(sourceClient,{chainId:sourceClients.chainId,hash:sourceHashes[hashes.indexOf(hash)],transmitter,attestedMessage:message});return {matched:true,finalized:e.finalityVerified,block:e.blockNumber.toString()};}));
 const historicalAttestation=await inspectHistoricalAttestation(client,{hash,chainId,domain:0,message,attestation}).then(e=>({status:'candidate',transactionPrestateMatched:e.transactionPrestateMatched,transactionIndexMatched:e.transactionIndexMatched,targetIndex:e.targetIndex,integratedConfigurationPrestate:e.configurationPrestate,integratedNonceStorage:e.nonceStorage,integratedTraceEvidence:e.traceEvidence,protocolEventMatched:e.eventBinding.finalityVerified,protocolEventLogIndex:e.eventBinding.logIndex,block:e.blockNumber.toString(),blockHash:e.blockHash,signers:e.signers.length,threshold:e.threshold.toString(),nonceConsumed:e.nonceConsumed,nonceUnusedAtParent:e.nonceUnusedAtParent,parentMembershipMatched:e.parentMembershipMatched,otherTransmitterActivity:e.otherTransmitterActivity,otherTransmitterEvents:e.otherTransmitterEvents,unrecognizedTransmitterEvents:e.unrecognizedTransmitterEvents,intraBlockConfigurationExcluded:e.intraBlockConfigurationExcluded,calldataMatched:e.calldataMatched,blockEndMembershipMatched:e.blockEndMembershipMatched,authorization:false}),e=>({status:'unresolved',error:String(e)}));
 const attesterEvidence=await inspectCctpxAttestation(client,{chainId,sourceDomain:6,destinationDomain:0,transmitter,message,attestation}).then(e=>({status:'candidate',signers:e.signers.length,authorization:false}),e=>({status:'unresolved',error:String(e)}));
 const traceCapability=await client.request({method:'debug_traceTransaction',params:[hash,{tracer:'prestateTracer',tracerConfig:{diffMode:true},timeout:'10s'}]} as never).then(result=>summarizeTrace(result,transmitter,('0x'+message.slice(26,90)) as Hex),()=>({available:false,configurationVerified:false}));
 const nonceSlot=keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[('0x'+message.slice(26,90)) as Hex,29n]));
 const nonceStorage=await (async()=>{if(tx.blockNumber===null||tx.blockNumber===0n)throw Error('Missing historical block');const before=await client.getStorageAt({address:transmitter,slot:nonceSlot,blockNumber:tx.blockNumber-1n});const after=await client.getStorageAt({address:transmitter,slot:nonceSlot,blockNumber:tx.blockNumber});return {before,after,transitionMatched:before!==undefined&&after!==undefined&&BigInt(before)===0n&&BigInt(after)===1n,configurationVerified:false};})().catch(()=>({transitionMatched:false,configurationVerified:false}));
 const recoveredForTrace=await recoverCctpxAttestationSigners(message,attestation);
 const accessTrace=await client.request({method:'debug_traceTransaction',params:[hash,{tracer:'prestateTracer',tracerConfig:{diffMode:false},timeout:'10s'}]} as never).then((result:unknown)=>{
 const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 if(!obj(result))return {status:'invalid',configurationVerified:false};
 const account=Object.entries(result).find(([key])=>key.toLowerCase()===transmitter.toLowerCase())?.[1];
 if(!obj(account)||!obj(account.storage))return {status:'unresolved',configurationVerified:false};
 const entries=Object.entries(account.storage);
 if(!entries.every(([key,value])=>/^0x[0-9a-f]{64}$/i.test(key)&&typeof value==='string'&&/^0x[0-9a-f]{64}$/i.test(value)))return {status:'invalid',configurationVerified:false};
 const membershipCandidates=recoveredForTrace.signers.map(signer=>({signer,mappings:Array.from({length:256},(_,i)=>i).flatMap(i=>{const key=keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'}],[signer,BigInt(i)]));const entry=entries.find(([slot])=>slot.toLowerCase()===key.toLowerCase());return entry?[{slot:i,key,value:entry[1]}]:[];})}));
 const thresholdCandidates=entries.filter(([key,value])=>BigInt(key)<256n&&BigInt(String(value))===BigInt(recoveredForTrace.signers.length)).map(([key])=>Number(BigInt(key)));
 return {status:'candidate',membershipCandidates,thresholdCandidates,storage:account.storage,configurationVerified:false};
 },()=>({status:'unavailable',configurationVerified:false}));

 return {accessTrace,nonceStorage,traceCapability,historicalAttestation,sourceBinding:sourceBinding.map(r=>r.status==='fulfilled'?r.value:{error:String(r.reason)}),attesterEvidence,delivery,amount:body.amount.toString(),fee:body.feeExecuted.toString(),expiration:body.expirationBlock.toString(),tokenMatched:true,authorization:false};
 }));
 console.log(JSON.stringify({hash,messageObservations:messageObservations.map(r=>r.status==='fulfilled'?r.value:{error:String(r.reason)}),observations:results.map((result,index)=>({provider:index===0?'PublicNode':'dRPC',status:result.status,evidence:result.status==='fulfilled'?result.value:undefined,error:result.status==='rejected'?String(result.reason):undefined})),settlementVerified:false,retryAuthorized:false}));
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
