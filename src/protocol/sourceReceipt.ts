import {decodeEventLog,getAddress,parseAbi,type Address,type Hex,type PublicClient} from 'viem';
import {decodeCctpxMessageBody} from './cctpxMessage';
const abi=parseAbi(['event MessageSent(bytes message)']);
export async function inspectCanonicalSourceMessage(client:PublicClient,input:{chainId:number;hash:Hex;transmitter:Address;attestedMessage:Hex}){
 if(await client.getChainId()!==input.chainId)throw new Error('RPC chain mismatch');
 const receipt=await client.getTransactionReceipt({hash:input.hash});
 if(receipt.status!=='success'||receipt.transactionHash.toLowerCase()!==input.hash.toLowerCase())throw new Error('Invalid source receipt');
 const finalized=await client.getBlock({blockTag:'finalized'});
 if((await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Noncanonical source receipt');
 const attested=input.attestedMessage.toLowerCase();
 if(!/^0x(?:[0-9a-f]{2})+$/.test(attested)||(attested.length<754&&!([684].includes(attested.length)&&attested.slice(298,322)==='8b99e90a0000000000000002')))throw new Error('Invalid attested message');
 const matches=receipt.logs.filter(log=>{
 if(getAddress(log.address)!==getAddress(input.transmitter))return false;
 try{
 const sent=decodeEventLog({abi,data:log.data,topics:log.topics}).args.message.toLowerCase();
 // V2 attestation can populate nonce, executed finality, fee and expiration.
 // Compare immutable header/body ranges, including hook data.
 if(attested.length===684&&attested.slice(298,322)==='8b99e90a0000000000000002'){
 const source=decodeCctpxMessageBody(('0x'+sent.slice(298)) as Hex);
 const destination=decodeCctpxMessageBody(('0x'+attested.slice(298)) as Hex);
 // Until fee-cap binding is verified, keep fee-bearing messages fail-closed.
 return sent.length===attested.length&&sent.slice(0,26)===attested.slice(0,26)&&sent.slice(90,290)===attested.slice(90,290)&&sent.slice(298,450)===attested.slice(298,450)&&sent.slice(578)===attested.slice(578)&&source.expirationBlock===0n&&source.feeExecuted===0n&&destination.feeExecuted===0n;
 }
 return sent.length===attested.length&&sent.slice(0,26)===attested.slice(0,26)&&sent.slice(90,290)===attested.slice(90,290)&&sent.slice(298,626)===attested.slice(298,626)&&sent.slice(754)===attested.slice(754);
 }catch{return false;}
 });
 if(matches.length!==1)throw new Error('Unique source message not established');
 return {hash:receipt.transactionHash,blockNumber:receipt.blockNumber,logIndex:matches[0].logIndex,finalityVerified:receipt.blockNumber<=finalized.number,executionEnabled:false as const};
}
// Candidate V2 immutable-field binding; verify offsets against official implementation and real fixtures before use.

export async function inspectSourceMessage(client:PublicClient,input:Parameters<typeof inspectCanonicalSourceMessage>[1]){
 const evidence=await inspectCanonicalSourceMessage(client,input);
 if(!evidence.finalityVerified)throw new Error('Source not finalized');
 return evidence;
}
