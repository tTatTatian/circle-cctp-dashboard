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
 const priorThreshold=await client.readContract({...read,blockNumber:blockNumber-1n,functionName:'signatureThreshold'});
 if(priorThreshold!==threshold)throw Error('Attester threshold changed across destination block');
 for(const signer of recovered.signers)if(!await client.readContract({...read,blockNumber:blockNumber-1n,functionName:'isEnabledAttester',args:[signer]}))throw Error('Historical parent attester mismatch');
 const prior=await client.readContract({...read,blockNumber:blockNumber-1n,functionName:'usedNonces',args:[nonce]});
 if(prior!==0n)throw Error('Nonce already consumed before destination block');
 const consumed=await client.readContract({...read,functionName:'usedNonces',args:[nonce]});
 if(consumed!==1n)throw Error('Nonce not consumed at receipt block');
 // Slot 29 is an empirically correlated Ethereum candidate, not an authenticated layout.
 const nonceStorage=await (async()=>{
 if(input.domain!==0)return {status:'unsupported' as const,configurationVerified:false as const};
 const slot=keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[nonce,29n]));
 const before=await client.getStorageAt({address:identity.transmitter,slot,blockNumber:blockNumber-1n});
 const after=await client.getStorageAt({address:identity.transmitter,slot,blockNumber});
 if(!before||!after||BigInt(before)!==prior||BigInt(after)!==consumed)return {status:'mismatch' as const,configurationVerified:false as const};
 return {status:'candidate' as const,slot,before,after,configurationVerified:false as const};
 })().catch(()=>({status:'unavailable' as const,configurationVerified:false as const}));
 if(await client.getChainId()!==input.chainId||(await client.getBlock({blockNumber})).hash!==receipt.blockHash)throw Error('Historical observation changed');
 return {nonceStorage,targetIndex,configurationStatus,blockLogBindingMatched:true as const,eventBinding,blockNumber,blockHash:receipt.blockHash,nonce,signers:recovered.signers,threshold,otherTransmitterActivity,otherTransmitterEvents,unrecognizedTransmitterEvents,intraBlockConfigurationExcluded:false as const,parentMembershipMatched:true as const,nonceUnusedAtParent:true as const,calldataMatched:true as const,nonceConsumed:true as const,blockEndMembershipMatched:true as const,attestationVerified:false as const,settlementVerified:false as const,retryAuthorized:false as const};
}
// End-of-block state is not transaction-index state; same-block configuration
// changes must be excluded before authorizing settlement.
