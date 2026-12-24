import {createPublicClient,http,encodeFunctionData,parseAbi,type Hex,type PublicClient} from 'viem';
import type {JournalStorage} from './journal';
import type {TransferRecord,RevertedTransactionEvidence} from './lifecycle';
import {readBurnReservation} from './testnetBurnRecovery';
import {bindDirectUsdcIntent} from './usdcV2Intent';
import {inspectSourceMessage} from './sourceReceipt';
import {lookupTestnetAttestation} from './attestation';
import {TESTNET_TRANSMITTER,testnetReceiveAbi} from './testnetSubmissionBoundary';
const equal=(a:unknown,b:string)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
const hash=(v:unknown):v is Hex=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const client=(url:string)=>createPublicClient({transport:http(url,{timeout:10000,retryCount:0})});
const sourcePeers=()=>[client('https://base-sepolia-rpc.publicnode.com'),client('https://sepolia.base.org')];
const destinationPeers=()=>[client('https://ethereum-sepolia-rpc.publicnode.com'),client('https://sepolia.drpc.org')];
export type RevertExpected={hash:Hex;chainId:number;wallet:string;target:string;data:Hex;afterBlock?:bigint};
export async function inspectFinalizedRevert(peer:PublicClient,expected:RevertExpected):Promise<RevertedTransactionEvidence>{
 if(await peer.getChainId()!==expected.chainId)throw Error('Revert RPC chain mismatch');
 const [tx,receipt,finalized]=await Promise.all([peer.getTransaction({hash:expected.hash}),peer.getTransactionReceipt({hash:expected.hash}),peer.getBlock({blockTag:'finalized'})]);
 if(!equal(tx.hash,expected.hash)||!equal(receipt.transactionHash,expected.hash)||!equal(tx.from,expected.wallet)||!equal(receipt.from,expected.wallet)||!equal(tx.to,expected.target)||!equal(receipt.to,expected.target)||!equal(tx.input,expected.data)||tx.value!==0n||receipt.status!=='reverted'||receipt.logs.length!==0||tx.blockNumber!==receipt.blockNumber||!hash(receipt.blockHash)||!equal(tx.blockHash,receipt.blockHash)||finalized.number<receipt.blockNumber||expected.afterBlock!==undefined&&receipt.blockNumber<=expected.afterBlock)throw Error('Exact finalized reverted transaction not established');
 const canonical=await peer.getBlock({blockNumber:receipt.blockNumber});
 if(canonical.number!==receipt.blockNumber||!equal(canonical.hash,receipt.blockHash))throw Error('Reverted receipt is not canonical');
 return {hash:expected.hash.toLowerCase(),blockHash:receipt.blockHash.toLowerCase(),blockNumber:receipt.blockNumber.toString()};
}
function agree(a:RevertedTransactionEvidence,b:RevertedTransactionEvidence){
 if(a.hash!==b.hash||a.blockHash!==b.blockHash||a.blockNumber!==b.blockNumber)throw Error('Independent reverted receipt observations disagree');
 return a;
}
export async function verifyRevertedTestnetSource(storage:JournalStorage,record:TransferRecord){
 if(!hash(record.sourceTx)||record.destinationTx)throw Error('Recorded raw source hash and no destination required');
 const saved=readBurnReservation(storage,record.id);
 if(!saved)throw Error('Original pre-broadcast review missing; keep the transfer locked');
 const {r}=saved;
 const proofs=await Promise.all(sourcePeers().map(async peer=>{
  if(!equal((await peer.getBlock({blockNumber:BigInt(r.anchor)})).hash,r.anchorHash))throw Error('Source reservation anchor changed');
  return inspectFinalizedRevert(peer,{hash:record.sourceTx as Hex,chainId:84532,wallet:r.wallet,target:r.target,data:r.data,afterBlock:BigInt(r.anchor)});
 }));
 return agree(proofs[0],proofs[1]);
}
const nonceAbi=parseAbi(['function usedNonces(bytes32) view returns (uint256)']);
export async function verifyRevertedTestnetMint(storage:JournalStorage,record:TransferRecord){
 if(!hash(record.sourceTx)||!hash(record.destinationTx))throw Error('Both recorded transaction hashes required');
 const saved=readBurnReservation(storage,record.id);
 if(!saved)throw Error('Original pre-broadcast review missing; keep the transfer locked');
 const {r,expected}=saved;
 const data=await lookupTestnetAttestation(6,record.sourceTx,AbortSignal.timeout(15000)) as {messages:{status:string;message:Hex;attestation:Hex}[]};
 if(data.messages.length!==1||data.messages[0].status!=='complete'||!/^0x(?:[0-9a-fA-F]{2})+$/.test(data.messages[0].attestation))throw Error('Unique complete Circle attestation required');
 const {message,attestation}=data.messages[0];
 const observations=await Promise.all(sourcePeers().map(async peer=>{
  const [tx,receipt,anchor]=await Promise.all([peer.getTransaction({hash:record.sourceTx as Hex}),peer.getTransactionReceipt({hash:record.sourceTx as Hex}),peer.getBlock({blockNumber:BigInt(r.anchor)})]);
  if(!equal(anchor.hash,r.anchorHash)||!equal(tx.hash,record.sourceTx!)||!equal(tx.blockHash,receipt.blockHash)||tx.blockNumber!==receipt.blockNumber||receipt.blockNumber<=BigInt(r.anchor)||!equal(tx.input,r.data)||tx.value!==0n)throw Error('Source reservation mismatch');
  const bound=bindDirectUsdcIntent(tx,message,expected);
  const proof=await inspectSourceMessage(peer,{chainId:84532,hash:record.sourceTx as Hex,transmitter:TESTNET_TRANSMITTER,attestedMessage:message});
  if(proof.blockNumber!==receipt.blockNumber)throw Error('Source observations changed');
  return {blockHash:receipt.blockHash,blockNumber:receipt.blockNumber,logIndex:proof.logIndex,nonce:bound.nonce};
 }));
 const [a,b]=observations;
 if(a.blockHash!==b.blockHash||a.blockNumber!==b.blockNumber||a.logIndex!==b.logIndex||a.nonce!==b.nonce||!hash(a.nonce))throw Error('Independent source observations disagree');
 const nonce=a.nonce;
 const mintData=encodeFunctionData({abi:testnetReceiveAbi,functionName:'receiveMessage',args:[message,attestation]});
 const proofs=await Promise.all(destinationPeers().map(async peer=>{
  const proof=await inspectFinalizedRevert(peer,{hash:record.destinationTx as Hex,chainId:11155111,wallet:r.wallet,target:TESTNET_TRANSMITTER,data:mintData});
  const [latest,finalized]=await Promise.all([peer.readContract({address:TESTNET_TRANSMITTER,abi:nonceAbi,functionName:'usedNonces',args:[nonce],blockTag:'latest'}),peer.readContract({address:TESTNET_TRANSMITTER,abi:nonceAbi,functionName:'usedNonces',args:[nonce],blockTag:'finalized'})]);
  if(latest!==0n||finalized!==0n)throw Error('Destination nonce not demonstrably unused');
  return proof;
 }));
 return {...agree(proofs[0],proofs[1]),nonce:nonce.toLowerCase()};
}
