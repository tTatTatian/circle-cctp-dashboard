import {getAddress,type Address,type Hex,type PublicClient} from 'viem';
export async function inspectCctpxSourceCandidates(client:PublicClient,input:{chainId:number;wallet:Address;hashes:readonly Hex[];transferContract:Address;transferSelector:Hex;eventTopic:Hex}){
 if(await client.getChainId()!==input.chainId)throw new Error('RPC chain mismatch');
 if(!/^0x[0-9a-fA-F]{8}$/.test(input.transferSelector)||!/^0x[0-9a-fA-F]{64}$/.test(input.eventTopic))throw new Error('Invalid contract evidence configuration');
 if(['0x095ea7b3','0x39509351'].includes(input.transferSelector.toLowerCase()))throw new Error('Approval is not transfer evidence');
 const candidates:Hex[]=[];
 for(const hash of new Set(input.hashes.map(h=>h.toLowerCase() as Hex))){
 const tx=await client.getTransaction({hash});
 const receipt=await client.getTransactionReceipt({hash});
 if(receipt.status!=='success'||receipt.transactionHash.toLowerCase()!==hash||!tx.to||getAddress(tx.from)!==getAddress(input.wallet)||getAddress(tx.to)!==getAddress(input.transferContract)||tx.input.slice(0,10).toLowerCase()!==input.transferSelector.toLowerCase())continue;
 if((await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Noncanonical source receipt');
 const events=receipt.logs.filter(l=>getAddress(l.address)===getAddress(input.transferContract)&&l.topics[0]?.toLowerCase()===input.eventTopic.toLowerCase());
 if(events.length===1)candidates.push(hash);
 }
 return {candidate:candidates.length===1?candidates[0]:null,ambiguous:candidates.length>1,retryAuthorized:false as const,replacementAllowed:false as const};
}
// Direct EOA candidate inspection only. Smart-account batches require separate
// event decoding and intent binding. Contract/selector/topic must be release-verified;
// caller-provided configuration is not trusted authorization.
