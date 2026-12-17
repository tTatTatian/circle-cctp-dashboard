import {decodeEventLog,getAddress,parseAbi,type Address,type Hex,type PublicClient} from 'viem';
const abi=parseAbi(['event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)']);
export async function inspectDestinationDeliveryBinding(client:PublicClient,input:{chainId:number;hash:Hex;transmitter:Address;message:Hex}){
 if(!/^0x(?:[0-9a-fA-F]{2})+$/.test(input.message)||(input.message.length<754&&!([678,684].includes(input.message.length)&&input.message.slice(298,322).toLowerCase()==='8b99e90a0000000000000002')))throw new Error('Invalid V2 message');
 if(await client.getChainId()!==input.chainId)throw new Error('RPC chain mismatch');
 const receipt=await client.getTransactionReceipt({hash:input.hash});
 if(receipt.status!=='success'||receipt.transactionHash.toLowerCase()!==input.hash.toLowerCase())throw new Error('Invalid destination receipt');
 const finalized=await client.getBlock({blockTag:'finalized'});
 if((await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Destination receipt not canonical');
 const hex=input.message.slice(2).toLowerCase();
 const matches=receipt.logs.filter(log=>{
 if(getAddress(log.address)!==getAddress(input.transmitter))return false;
 try{const {args}=decodeEventLog({abi,data:log.data,topics:log.topics});return args.sourceDomain===Number(BigInt('0x'+hex.slice(8,16)))&&args.nonce.toLowerCase()==='0x'+hex.slice(24,88)&&args.sender.toLowerCase()==='0x'+hex.slice(88,152)&&args.finalityThresholdExecuted===Number(BigInt('0x'+hex.slice(288,296)))&&args.messageBody.toLowerCase()==='0x'+hex.slice(296);}catch{return false;}
 });
 if(matches.length!==1)throw new Error('Unique destination message not established');
 return {hash:receipt.transactionHash,blockNumber:receipt.blockNumber,logIndex:matches[0].logIndex,finalityVerified:receipt.blockNumber<=finalized.number,executionEnabled:false as const};
}
// Candidate ABI and offsets require official source and real receipt verification.

export async function inspectDestinationBinding(client:PublicClient,input:Parameters<typeof inspectDestinationDeliveryBinding>[1]){
 const evidence=await inspectDestinationDeliveryBinding(client,input);
 if(!evidence.finalityVerified)throw new Error('Destination receipt not finalized');
 return evidence;
}
