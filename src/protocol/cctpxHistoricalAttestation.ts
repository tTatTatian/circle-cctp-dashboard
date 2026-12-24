import {matchesTransactionPrestate} from './cctpxPrestatePolicy';
import {inspectDestinationBinding} from './destinationBinding';
import {classifyTransmitterEvent} from './cctpxTransmitterEvents';
import {decodeFunctionData,parseAbi,keccak256,encodeAbiParameters,type PublicClient,type Hex} from 'viem';
import {verifyCctpxDestinationTransmitter} from './cctpxContractIdentity';
import {recoverCctpxAttestationSigners} from './cctpxAttestationSignatures';
import {inspectCctpxDestinationReceipt} from './cctpxDestinationReceipt';
const abi=parseAbi(['function signatureThreshold() view returns (uint256)','function isEnabledAttester(address) view returns (bool)','function usedNonces(bytes32) view returns (uint256)']);
export async function inspectHistoricalAttestation(client:PublicClient,input:{hash:Hex;chainId:number;domain:number;message:Hex;attestation:Hex}){
 const receipt=await inspectCctpxDestinationReceipt(client,input);
 const tx=await client.getTransactionReceipt({hash:input.hash});
 if(tx.blockHash!==receipt.blockHash||tx.blockNumber===0n)throw Error('Historical receipt mismatch');
 const blockNumber=tx.blockNumber;
 const identity=await verifyCctpxDestinationTransmitter(client,input.domain,blockNumber);
 if(identity.blockHash!==receipt.blockHash||identity.chainId!==input.chainId)throw Error('Historical identity mismatch');
 const transaction=await client.getTransaction({hash:input.hash});
 if(transaction.blockHash!==receipt.blockHash||transaction.to?.toLowerCase()!==identity.transmitter.toLowerCase()||transaction.hash.toLowerCase()!==input.hash.toLowerCase())throw Error('Historical transaction mismatch');
 const decoded=decodeFunctionData({abi:parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']),data:transaction.input});
 if(decoded.args[0].toLowerCase()!==input.message.toLowerCase()||decoded.args[1].toLowerCase()!==input.attestation.toLowerCase())throw Error('Historical calldata mismatch');
 const eventBinding=await inspectDestinationBinding(client,{chainId:input.chainId,hash:input.hash,transmitter:identity.transmitter,message:input.message});
 if(eventBinding.blockNumber!==blockNumber)throw Error('Historical protocol event block mismatch');
 const recovered=await recoverCctpxAttestationSigners(input.message,input.attestation);
 const nonce=('0x'+input.message.slice(26,90)) as Hex;
 if(!/^0x[0-9a-fA-F]{64}$/.test(nonce)||BigInt(nonce)===0n)throw Error('Invalid nonce');
 const read={address:identity.transmitter,abi,blockNumber} as const;
 const threshold=await client.readContract({...read,functionName:'signatureThreshold'});
 if(threshold===0n||threshold!==BigInt(recovered.signers.length))throw Error('Historical threshold mismatch');
 for(const signer of recovered.signers)if(!await client.readContract({...read,functionName:'isEnabledAttester',args:[signer]}))throw Error('Historical attester mismatch');
 const parent=await client.getBlock({blockNumber:blockNumber-1n});
 const current=await client.getBlock({blockNumber});
 if(!parent.hash||current.parentHash!==parent.hash||current.hash!==receipt.blockHash)throw Error('Historical parent mismatch');
 const priorIdentity=await verifyCctpxDestinationTransmitter(client,input.domain,blockNumber-1n);
 if(priorIdentity.blockHash!==parent.hash||priorIdentity.transmitter!==identity.transmitter)throw Error('Historical parent identity mismatch');
 const transmitterLogs=await client.getLogs({address:identity.transmitter,fromBlock:blockNumber,toBlock:blockNumber});
 if(transmitterLogs.some(log=>log.blockHash!==receipt.blockHash||log.removed))throw Error('Noncanonical transmitter logs');
 const targetLogs=transmitterLogs.filter(log=>log.transactionHash?.toLowerCase()===input.hash.toLowerCase());
 const boundEvent=targetLogs.filter(log=>log.logIndex===eventBinding.logIndex&&classifyTransmitterEvent(log).classification==='candidate-message-received');
 if(boundEvent.length!==1)throw Error('Historical block log and receipt event mismatch');
 const otherTransmitterActivity=transmitterLogs.filter(log=>log.transactionHash?.toLowerCase()!==input.hash.toLowerCase()).length;
 const otherTransmitterEvents=transmitterLogs.filter(log=>log.transactionHash?.toLowerCase()!==input.hash.toLowerCase()).map(log=>({transactionHash:log.transactionHash,logIndex:log.logIndex,topic0:log.topics[0]??null,...classifyTransmitterEvent(log)}));
 const allTransmitterEvents=transmitterLogs.map(log=>classifyTransmitterEvent(log));
 const unrecognizedTransmitterEvents=allTransmitterEvents.filter(event=>event.classification==='unknown'||event.classification==='invalid').length;
 const configurationStatus=unrecognizedTransmitterEvents>0?'unrecognized-events-present' as const:'transaction-index-verification-required' as const;
 const blockTransactions=await client.getBlock({blockNumber,includeTransactions:true});
 if(blockTransactions.hash!==receipt.blockHash)throw Error('Historical transaction list block mismatch');
 const targetIndex=blockTransactions.transactions.findIndex(t=>t.hash.toLowerCase()===input.hash.toLowerCase());
 if(targetIndex<0||targetIndex!==tx.transactionIndex)throw Error('Historical transaction index mismatch');
 const indexedTransaction=blockTransactions.transactions[targetIndex];
 if(indexedTransaction.blockHash!==receipt.blockHash||indexedTransaction.transactionIndex!==targetIndex||indexedTransaction.to?.toLowerCase()!==identity.transmitter.toLowerCase()||indexedTransaction.input.toLowerCase()!==transaction.input.toLowerCase()||transaction.transactionIndex!==targetIndex)throw Error('Historical indexed transaction binding mismatch');
 const transactionIndexMatched=true as const;
 const priorThreshold=await client.readContract({...read,blockNumber:blockNumber-1n,functionName:'signatureThreshold'});
 if(priorThreshold!==threshold)throw Error('Attester threshold changed across destination block');
 for(const signer of recovered.signers)if(!await client.readContract({...read,blockNumber:blockNumber-1n,functionName:'isEnabledAttester',args:[signer]}))throw Error('Historical parent attester mismatch');
 const prior=await client.readContract({...read,blockNumber:blockNumber-1n,functionName:'usedNonces',args:[nonce]});
 if(prior!==0n)throw Error('Nonce already consumed before destination block');
 const consumed=await client.readContract({...read,functionName:'usedNonces',args:[nonce]});
 if(consumed!==1n)throw Error('Nonce not consumed at receipt block');
 // Ethereum layout compiled from Circle a92a2b4e7e6ef99bf0b05dca71780f5ec190e729.
 // Provenance CI 50845031530: exact runtime and immutable values matched.
 // Layout provenance is scoped to the fingerprint checked below.
 const layout=input.domain===0?{implementation:'0xa30c41865729c248067704d4db9f38385cbe1186',hash:'0x297080a27a2eac52d1be79af05bfa640a70b9dbc80f68fbb9e8db530e44924fd'}:input.domain===6?{implementation:'0x7db629f6acc20be49a0a7565c21cc178e9ac21e3',hash:'0x1c103738027742a17d3758356fc53deff294f9ac593189e104542e781c6f04a5'}:undefined;
 // Base and Ethereum compiler/runtime provenance: CI 51619477529.
 const nonceStorage=await (async()=>{
 if(!layout)return {status:'unsupported' as const,configurationVerified:false as const};
 const slot=keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[nonce,29n]));
 const before=await client.getStorageAt({address:identity.transmitter,slot,blockNumber:blockNumber-1n});
 const after=await client.getStorageAt({address:identity.transmitter,slot,blockNumber});
 if(!before||!after||BigInt(before)!==prior||BigInt(after)!==consumed)return {status:'mismatch' as const,configurationVerified:false as const};
 return {status:'candidate' as const,slot,before,after,configurationVerified:false as const};
 })().catch(()=>({status:'unavailable' as const,configurationVerified:false as const}));
 const traceEvidence=await (async()=>{
 if(nonceStorage.status!=='candidate')return {status:'unresolved' as const,configurationVerified:false as const};
 const result:unknown=await client.request({method:'debug_traceTransaction',params:[input.hash,{tracer:'prestateTracer',tracerConfig:{diffMode:true},timeout:'10s'}]} as never);
 const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 if(!obj(result)||!obj(result.pre)||!obj(result.post))throw Error('Invalid trace shape');
 const account=(side:Record<string,unknown>)=>Object.entries(side).find(([key])=>key.toLowerCase()===identity.transmitter.toLowerCase())?.[1];
 const pre=account(result.pre),post=account(result.post);
 if(!obj(pre)||!obj(post)||!obj(post.storage))throw Error('Missing transmitter trace');
 const before=pre.storage===undefined?{}:pre.storage;
 if(!obj(before))throw Error('Invalid pre-state storage');
 const entries=Object.entries(post.storage);
 const matched=entries.length===1&&entries[0][0].toLowerCase()===nonceStorage.slot.toLowerCase()&&typeof entries[0][1]==='string'&&/^0x[0-9a-f]{64}$/i.test(entries[0][1])&&BigInt(entries[0][1])===consumed&&Object.keys(before).length===0;
 return {status:matched?'candidate' as const:'mismatch' as const,configurationVerified:false as const};
 })().catch(()=>({status:'unavailable' as const,configurationVerified:false as const}));
 const configurationPrestate=await (async()=>{
 if(!layout||nonceStorage.status!=='candidate')return {status:'unsupported' as const,configurationVerified:false as const};
 const result:unknown=await client.request({method:'debug_traceTransaction',params:[input.hash,{tracer:'prestateTracer',tracerConfig:{diffMode:false},timeout:'10s'}]} as never);
 const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 if(!obj(result))throw Error('Invalid prestate');
 const account=Object.entries(result).find(([key])=>key.toLowerCase()===identity.transmitter.toLowerCase())?.[1];
 if(!obj(account)||!obj(account.storage))throw Error('Missing prestate storage');
 const storage=account.storage;
 const word=(key:string)=>{const v=Object.entries(storage).find(([k])=>k.toLowerCase()===key.toLowerCase())?.[1];if(typeof v!=='string'||!/^0x[0-9a-f]{64}$/i.test(v))throw Error('Missing storage word');return BigInt(v);};
 const implementationAddress=layout.implementation;
 const implementationAccount=Object.entries(result).find(([key])=>key.toLowerCase()===implementationAddress)?.[1];
 const implementationCode=obj(implementationAccount)?implementationAccount.code:undefined;
 const traceCodeMatched=typeof implementationCode==='string'&&/^0x(?:[0-9a-f]{2})+$/i.test(implementationCode)&&keccak256(implementationCode as Hex)===layout.hash;
 const thresholdMatched=word('0x'+(4n).toString(16).padStart(64,'0'))===threshold;
 const membershipIndexes=recovered.signers.map(signer=>word(keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'}],[signer,6n]))));
 const membershipMatched=membershipIndexes.every(index=>index>0n)&&new Set(membershipIndexes).size===membershipIndexes.length;
 // Cross-check candidate layout against the public getters at both canonical block boundaries.
 const thresholdSlot=('0x'+(4n).toString(16).padStart(64,'0')) as Hex;
 let boundaryStorageMatched=true;
 for(const height of [blockNumber-1n,blockNumber]){
 const thresholdWord=await client.getStorageAt({address:identity.transmitter,slot:thresholdSlot,blockNumber:height});
 if(!thresholdWord||BigInt(thresholdWord)!==threshold)boundaryStorageMatched=false;
 for(let i=0;i<recovered.signers.length;i++){
 const slot=keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'}],[recovered.signers[i],6n]));
 const value=await client.getStorageAt({address:identity.transmitter,slot,blockNumber:height});
 if(!value||BigInt(value)!==membershipIndexes[i])boundaryStorageMatched=false;
 }
 }
 const nonceUnused=word(nonceStorage.slot)===0n;
 const implementationMatched=word('0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc')===BigInt(layout.implementation);
 const storageLayoutAuthenticated=implementationMatched&&traceCodeMatched;
 return {status:thresholdMatched&&membershipMatched&&nonceUnused&&storageLayoutAuthenticated&&boundaryStorageMatched?'candidate' as const:'mismatch' as const,thresholdMatched,membershipMatched,nonceUnused,implementationMatched,traceCodeMatched,boundaryStorageMatched,storageLayoutAuthenticated,configurationVerified:false as const};
 })().catch(()=>({status:'unavailable' as const,configurationVerified:false as const}));
 if(await client.getChainId()!==input.chainId||(await client.getBlock({blockNumber})).hash!==receipt.blockHash)throw Error('Historical observation changed');
 const transactionPrestateMatched=matchesTransactionPrestate({transactionIndexMatched,configurationStatus:configurationPrestate.status,nonceStatus:nonceStorage.status,traceStatus:traceEvidence.status,unrecognizedTransmitterEvents});
 // RPC trace corroboration is not an independent execution proof.
 return {transactionPrestateMatched,configurationPrestate,traceEvidence,nonceStorage,targetIndex,transactionIndexMatched,configurationStatus,blockLogBindingMatched:true as const,eventBinding,blockNumber,blockHash:receipt.blockHash,nonce,signers:recovered.signers,threshold,otherTransmitterActivity,otherTransmitterEvents,unrecognizedTransmitterEvents,intraBlockConfigurationExcluded:false as const,parentMembershipMatched:true as const,nonceUnusedAtParent:true as const,calldataMatched:true as const,nonceConsumed:true as const,blockEndMembershipMatched:true as const,attestationVerified:false as const,settlementVerified:false as const,retryAuthorized:false as const};
}
// End-of-block state is not transaction-index state; same-block configuration
// changes must be excluded before authorizing settlement.
