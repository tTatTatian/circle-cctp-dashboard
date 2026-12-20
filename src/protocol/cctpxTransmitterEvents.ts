import {decodeEventLog,parseAbi,toEventSelector,type Hex} from 'viem';
const abi=parseAbi(['event MessageSent(bytes message)','event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)']);
export function classifyTransmitterEvent(log:{data:Hex;topics:[]|[Hex,...Hex[]]}){
 const topic=log.topics[0]?.toLowerCase();
 const event=abi.find(item=>toEventSelector(item).toLowerCase()===topic);
 if(!event)return {classification:'unknown' as const,configurationExcluded:false as const};
 try{const decoded=decodeEventLog({abi,data:log.data,topics:log.topics,strict:true});
 return {classification:decoded.eventName==='MessageSent'?'candidate-message-sent' as const:'candidate-message-received' as const,configurationExcluded:false as const};
 }catch{return {classification:'invalid' as const,configurationExcluded:false as const};}
}
// Candidate ABI matching is not proof of absence of configuration changes.
