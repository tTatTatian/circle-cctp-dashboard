import {getAddress,decodeEventLog,parseAbi,type Address,type Hex,type PublicClient} from 'viem';
const abi=parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)']);
export async function inspectDestinationDelivery(client:PublicClient,expected:{chainId:number;hash:Hex;token:Address;recipient:Address;netAmount:bigint}){
 if(expected.netAmount<=0n||await client.getChainId()!==expected.chainId)throw new Error('Invalid destination expectation');
 const receipt=await client.getTransactionReceipt({hash:expected.hash});
 if(receipt.status!=='success'||receipt.transactionHash.toLowerCase()!==expected.hash.toLowerCase())throw new Error('Destination transaction unsuccessful');
 const finalized=await client.getBlock({blockTag:'finalized'});
 const canonical=await client.getBlock({blockNumber:receipt.blockNumber});
 if(canonical.hash!==receipt.blockHash)throw new Error('Noncanonical receipt');
 const matches=receipt.logs.filter(log=>{
 if(getAddress(log.address)!==getAddress(expected.token))return false;
 try{const event=decodeEventLog({abi,data:log.data,topics:log.topics});return BigInt(event.args.from)===0n&&getAddress(event.args.to)===getAddress(expected.recipient)&&event.args.value===expected.netAmount;}catch{return false;}
 });
 if(matches.length!==1)throw new Error('Expected unique mint event not found');
 return {hash:receipt.transactionHash,blockNumber:receipt.blockNumber,logIndex:matches[0].logIndex,finalityVerified:receipt.blockNumber<=finalized.number};
}
// Direct mint evidence only. Must also bind the transmitter message/nonce to the original burn before settlement.

export async function inspectDestinationMint(client:PublicClient,expected:Parameters<typeof inspectDestinationDelivery>[1]){
 const evidence=await inspectDestinationDelivery(client,expected);
 if(!evidence.finalityVerified)throw new Error('Destination not finalized');
 return evidence;
}
