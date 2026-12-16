import {getAddress,parseAbiItem,decodeEventLog,type PublicClient,type Address,type Hex} from 'viem';
const transfer=parseAbiItem('event Transfer(address indexed from,address indexed to,uint256 value)');
export async function inspectEurcDestination(client:PublicClient,input:{chainId:number;hash:Hex;token:Address;recipient:Address;expectedAmount:bigint}){
 if(input.expectedAmount<=0n||await client.getChainId()!==input.chainId)throw new Error('Invalid destination context');
 const receipt=await client.getTransactionReceipt({hash:input.hash});
 if(receipt.status!=='success'||receipt.transactionHash.toLowerCase()!==input.hash.toLowerCase())throw new Error('Destination receipt unsuccessful');
 if((await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Noncanonical destination receipt');
 const matches=receipt.logs.filter(log=>{
 if(getAddress(log.address)!==getAddress(input.token))return false;
 try{
 const decoded=decodeEventLog({abi:[transfer],data:log.data,topics:log.topics});
 return getAddress(decoded.args.to)===getAddress(input.recipient)&&decoded.args.value===input.expectedAmount;
 }catch{return false;}
 });
 if(matches.length!==1)throw new Error('Expected unique EURC delivery');
 const finalized=await client.getBlock({blockTag:'finalized'});
 return {destinationTx:receipt.transactionHash,blockHash:receipt.blockHash,tokenDeliveryMatched:true,finalityVerified:finalized.number!==null&&finalized.number>=receipt.blockNumber,sourceMessageBound:false as const,retryAuthorized:false as const};
}
// A matching token transfer is only candidate evidence. The authenticated
// source message and destination protocol event must also be bound before
// marking delivery complete or unlocking another transfer.
