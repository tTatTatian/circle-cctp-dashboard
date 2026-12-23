import {getAddress,decodeFunctionData,parseAbi,type Hex,type PublicClient} from 'viem';
import {inspectCctpxSourceForReconciliation} from './cctpxVerifiedSource';
import {cctpxServiceAddresses} from './cctpxDecoder';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import type {EurcIntent} from './cctpxIntentBinding';
const approveAbi=parseAbi(['function approve(address spender,uint256 amount) returns (bool)']);
// Approval-only direct calls may be ignored only when bound to the recorded
// wallet, verified token, intended spender and canonical finalized receipt.
export async function isFinalizedApproval(client:PublicClient,hash:Hex,tx:{from:string;to:string|null;input:Hex;hash:Hex;blockHash:Hex|null},wallet:string,token:string,manager:string){
 if(!tx.to||getAddress(tx.to)!==getAddress(token)||!tx.input.startsWith('0x095ea7b3'))return false;
 if(getAddress(tx.from)!==getAddress(wallet)||tx.hash.toLowerCase()!==hash||tx.input.length!==138)throw Error('Unsupported batch approval');
 const {args:[spender]}=decodeFunctionData({abi:approveAbi,data:tx.input});
 if(![getAddress(manager),getAddress(cctpxServiceAddresses.mainnet)].includes(getAddress(spender)))throw Error('Unexpected batch approval spender');
 const receipt=await client.getTransactionReceipt({hash});
 const block=await client.getBlock({blockNumber:receipt.blockNumber});
 const finalized=await client.getBlock({blockTag:'finalized'});
 if(receipt.status!=='success'||receipt.transactionHash.toLowerCase()!==hash||receipt.blockHash!==tx.blockHash||block.hash!==receipt.blockHash||finalized.number===null||finalized.number<receipt.blockNumber)throw Error('Unconfirmed batch approval');
 return true;
}
// A unique full source proof permits recording a hash only. Never retries or burns.
export async function recoverInterruptedSource(client:PublicClient,chainId:number,intent:EurcIntent,hashes:readonly string[],speed:'FAST'|'SLOW'){
 if(![0,6].includes(intent.source)||![0,6].includes(intent.destination)||intent.source===intent.destination||hashes.length===0||hashes.length>20||hashes.some(h=>!/^0x[0-9a-f]{64}$/i.test(h))||!['FAST','SLOW'].includes(speed))throw Error('Unsupported interrupted source recovery');
 if(await client.getChainId()!==chainId)throw Error('Source chain mismatch');
 const registry=await fetchMainnetEurcRegistry(intent.source,intent.destination);
 const token=registry.deployments.find(d=>d.domainId===intent.source);
 if(!token)throw Error('Source token missing');
 const candidates:Awaited<ReturnType<typeof inspectCctpxSourceForReconciliation>>[]=[];
 for(const hash of new Set(hashes.map(h=>h.toLowerCase() as Hex))){
  const tx=await client.getTransaction({hash});
  if(tx.hash.toLowerCase()!==hash||!tx.to)throw Error('Unsupported batch transaction');
  if(await isFinalizedApproval(client,hash,tx,intent.wallet,token.tokenAddress,token.tokenManagerAddress))continue;
  // Contract-mediated calls are accepted only through full unique call trace,
  // exact recorded smart account, protocol message, bytecode and token debit.
  candidates.push(await inspectCctpxSourceForReconciliation(client,{hash,chainId,intent,registry,speed}));
 }
 if(candidates.length!==1)throw Error('No unique finalized source transfer');
 const result=candidates[0];
 return {sourceTx:result.sourceTx,blockHash:result.blockHash,messageHash:result.messageHash,sourceCallHash:result.sourceCallHash,sourceKind:result.sourceKind};
}
