import {getAddress,decodeEventLog,parseAbiItem,type Address,type Hex,type PublicClient} from 'viem';
import {inspectCanonicalCctpxIntent} from './cctpxCanonicalIntent';
import {verifyCctpxContractIdentity} from './cctpxContractIdentity';
import {documentedMainnetContracts} from './trustedContracts';
import type {EurcIntent} from './cctpxIntentBinding';
import type {fetchMainnetEurcRegistry} from './cctpxRegistry';
const transfer=parseAbiItem('event Transfer(address indexed from,address indexed to,uint256 value)');
export async function requireTokenMovement(client:PublicClient,input:{hash:Hex;blockHash:Hex;token:Address;senders:readonly Address[];recipient:Address;amount:bigint}){
 const receipt=await client.getTransactionReceipt({hash:input.hash});
 if(receipt.transactionHash.toLowerCase()!==input.hash||receipt.status!=='success'||receipt.blockHash!==input.blockHash)throw Error('Token movement receipt mismatch');
 const matches=receipt.logs.filter(log=>{
  if(getAddress(log.address)!==input.token)return false;
  try{const {args}=decodeEventLog({abi:[transfer],data:log.data,topics:log.topics,strict:true});return input.senders.includes(getAddress(args.from))&&getAddress(args.to)===input.recipient&&args.value===input.amount;}catch{return false;}
 });
 if(matches.length!==1)throw Error('Exact token movement not uniquely proven');
}

export async function inspectCctpxSourceForReconciliation(client:PublicClient,input:{hash:Hex;chainId:number;intent:EurcIntent;registry:Awaited<ReturnType<typeof fetchMainnetEurcRegistry>>;speed:'FAST'|'SLOW'}){
 if(!['FAST','SLOW'].includes(input.speed))throw Error('Invalid original speed');
 const {intent,registry}=input;
 const deployment=registry.deployments.find(d=>d.domainId===intent.source);
 if(!deployment)throw Error('Source registry deployment missing');
 const original=await inspectCanonicalCctpxIntent(client,{hash:input.hash,chainId:input.chainId,environment:'mainnet',settlementOnlyContractSource:true,intent,registry,transmitter:documentedMainnetContracts(intent.source).messageTransmitter});
 const identity=await verifyCctpxContractIdentity(client,intent.source,original.blockNumber);
 if(identity.blockHash!==original.blockHash||original.decoded.minFinalityThreshold!==(input.speed==='FAST'?1000:2000))throw Error('Source identity or speed mismatch');
 await requireTokenMovement(client,{hash:input.hash,blockHash:original.blockHash,token:getAddress(deployment.tokenAddress),senders:[getAddress(intent.wallet)],recipient:getAddress(deployment.tokenManagerAddress),amount:original.decoded.amount});
 if((await client.getBlock({blockNumber:original.blockNumber})).hash!==original.blockHash)throw Error('Source observation changed');
 return {...original,identity};
}
type Observation={sourceTx:Hex;blockHash:Hex;messageHash:Hex;sourceCallHash:Hex;sourceKind:'direct'|'contract'};
export function requireMatchingSource<T extends Observation>(observations:readonly T[]):T{
 const first=observations[0];
 if(observations.length<2||!first||observations.some(o=>![o.sourceTx,o.blockHash,o.messageHash,o.sourceCallHash].every(v=>/^0x[0-9a-f]{64}$/i.test(v))||o.sourceTx!==first.sourceTx||o.blockHash!==first.blockHash||o.messageHash!==first.messageHash||o.sourceCallHash!==first.sourceCallHash||o.sourceKind!==first.sourceKind))throw Error('Independent source RPC observations unavailable or disagree');
 return first;
}
