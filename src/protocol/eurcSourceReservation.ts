import {getAddress,type Hex} from 'viem';
import {assertExactEurcPlannedCall,type EurcPlannedCall,type buildEurcSourcePlan} from './eurcDirectPlan';
import {independentRead} from './conventionalRpc';
import {requireAgreement} from './conventionalCctp';
import type {JournalStorage} from './journal';

export type EurcSourceAction='approval'|'transfer';
type Plan=ReturnType<typeof buildEurcSourcePlan>;
type StoredCall=Omit<EurcPlannedCall,'value'>&{value:string};
export type EurcSourceReservation={version:1;id:string;action:EurcSourceAction;nonce:number;call:StoredCall;createdAt:number;hash?:Hex;finalizedBlockHash?:Hex};
const isHash=(v:unknown):v is Hex=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const key=(id:string,action:EurcSourceAction)=>{
 if(!/^[a-zA-Z0-9-]{1,128}$/.test(id)||!['approval','transfer'].includes(action))throw Error('Invalid EURC source reservation identity');
 return 'circle-eurc-source-action-v1:'+id+':'+action;
};
const encode=(c:EurcPlannedCall):StoredCall=>({...c,value:c.value.toString()});
function decode(c:StoredCall):EurcPlannedCall{
 if(!c||![1,8453].includes(c.chainId)||!/^0x(?:[0-9a-f]{2})+$/i.test(c.data)||!/^\d+$/.test(c.value))throw Error('Invalid reserved EURC call');
 return {...c,from:getAddress(c.from),to:getAddress(c.to),value:BigInt(c.value)};
}
function read(storage:JournalStorage,id:string,action:EurcSourceAction){
 const raw=storage.getItem(key(id,action));
 if(raw===null)return null;
 const row=JSON.parse(raw) as EurcSourceReservation;
 if(!row||row.version!==1||row.id!==id||row.action!==action||!Number.isSafeInteger(row.nonce)||row.nonce<0||!Number.isSafeInteger(row.createdAt)||row.hash!==undefined&&!isHash(row.hash)||row.finalizedBlockHash!==undefined&&(!row.hash||!isHash(row.finalizedBlockHash)))throw Error('Malformed EURC source reservation');
 decode(row.call);return {raw,row};
}
function write(storage:JournalStorage,id:string,action:EurcSourceAction,row:EurcSourceReservation){
 const k=key(id,action),raw=JSON.stringify(row);
 storage.setItem(k,raw);
 if(storage.getItem(k)!==raw)throw Error('EURC source reservation persistence failed');
 return row;
}
// Caller must hold the common cross-tab recovery lock. A reservation is
// persisted before any future wallet invocation and never expires automatically.
export function reserveEurcSourceAction(storage:JournalStorage,id:string,action:EurcSourceAction,plan:Plan,nonce:number){
 if(!Number.isSafeInteger(nonce)||nonce<0)throw Error('Invalid reviewed wallet nonce');
 if(read(storage,id,action))throw Error('EURC source action already reserved; reconcile before repeating');
 if(action==='approval'&&read(storage,id,'transfer'))throw Error('EURC transfer already reserved');
 const prior=read(storage,id,'approval');
 if(action==='transfer'&&prior){
  if(!prior.row.finalizedBlockHash||!prior.row.hash)throw Error('Original EURC approval unresolved');
  assertExactEurcPlannedCall(plan.approval,decode(prior.row.call));
  if(nonce<=prior.row.nonce)throw Error('Transfer nonce must follow approval');
 }
 return write(storage,id,action,{version:1,id,action,nonce,call:encode(plan[action]),createdAt:Date.now()});
}
export function recordEurcSourceActionHash(storage:JournalStorage,id:string,action:EurcSourceAction,hash:Hex){
 const entry=read(storage,id,action);
 if(!entry||!isHash(hash)||entry.row.hash&&entry.row.hash.toLowerCase()!==hash.toLowerCase())throw Error('Missing reservation or conflicting source hash');
 if(entry.row.hash)return entry.row;
 return write(storage,id,action,{...entry.row,hash:hash.toLowerCase() as Hex});
}
export async function verifyReservedEurcSourceAction(storage:JournalStorage,id:string,action:EurcSourceAction,hash:Hex){
 const entry=read(storage,id,action);
 if(!entry||!isHash(hash)||entry.row.hash&&entry.row.hash.toLowerCase()!==hash.toLowerCase())throw Error('No matching reserved EURC action');
 const expected=decode(entry.row.call),domain=expected.chainId===8453?6:0;
 const proof=requireAgreement(await independentRead(domain,'reserved EURC source receipt',async c=>{
  const [tx,receipt,finalized]=await Promise.all([c.getTransaction({hash}),c.getTransactionReceipt({hash}),c.getBlock({blockTag:'finalized'})]);
  if(!tx.to||tx.hash.toLowerCase()!==hash.toLowerCase()||receipt.transactionHash.toLowerCase()!==hash.toLowerCase()||receipt.status!=='success'||tx.blockHash!==receipt.blockHash||tx.nonce!==entry.row.nonce||finalized.number===null||receipt.blockNumber>finalized.number)throw Error('Reserved transaction not uniquely finalized and successful');
  assertExactEurcPlannedCall(expected,{chainId:expected.chainId,from:tx.from,to:tx.to,data:tx.input,value:tx.value});
  const block=await c.getBlock({blockNumber:receipt.blockNumber});
  if(block.hash!==receipt.blockHash)throw Error('Reserved transaction receipt no longer canonical');
  return {hash:hash.toLowerCase() as Hex,blockHash:receipt.blockHash,blockNumber:receipt.blockNumber};
 },30000));
 if(storage.getItem(key(id,action))!==entry.raw)throw Error('EURC reservation changed during verification');
 return write(storage,id,action,{...entry.row,hash:proof.hash,finalizedBlockHash:proof.blockHash});
}
// A reservation is not an execution grant; no wallet invocation occurs here.

export function getEurcSourceReservation(storage:JournalStorage,id:string,action:EurcSourceAction){return read(storage,id,action)?.row??null;}

// Only a wallet's explicit user rejection, with no returned hash, is eligible.
// An unknown provider error or missing receipt must never release a reservation.
export async function archiveRejectedEurcSourceAction(storage:JournalStorage&{removeItem(key:string):void},id:string,action:EurcSourceAction){
 const entry=read(storage,id,action);
 if(!entry||entry.row.hash||entry.row.finalizedBlockHash)throw Error('Original source action has a hash or is unavailable');
 const call=decode(entry.row.call),domain=call.chainId===8453?6:0;
 const observed=requireAgreement(await independentRead(domain,'EURC rejected wallet request nonce',async c=>{
  const [latest,pending]=await Promise.all([c.getTransactionCount({address:call.from,blockTag:'latest'}),c.getTransactionCount({address:call.from,blockTag:'pending'})]);
  return {latest,pending};
 }));
 if(observed.latest!==entry.row.nonce||observed.pending!==entry.row.nonce||storage.getItem(key(id,action))!==entry.raw)throw Error('Wallet nonce changed; recover original action rather than retry');
 const archiveKey='circle-eurc-rejected-v1:'+id+':'+action+':'+crypto.randomUUID();
 const archived=JSON.stringify({version:1,reservation:entry.row,observed,verifiedAt:Date.now(),walletRejected:true});
 storage.setItem(archiveKey,archived);
 if(storage.getItem(archiveKey)!==archived)throw Error('Rejected request archive failed');
 storage.removeItem(key(id,action));
 if(storage.getItem(key(id,action))!==null)throw Error('Rejected request remains reserved');
}
export async function verifyReservedEurcSourceRevert(storage:JournalStorage,id:string,action:EurcSourceAction,hash:Hex){
 const entry=read(storage,id,action);
 if(!entry||!isHash(hash)||entry.row.hash&&entry.row.hash.toLowerCase()!==hash.toLowerCase()||entry.row.finalizedBlockHash)throw Error('No matching unresolved source reservation');
 const expected=decode(entry.row.call),domain=expected.chainId===8453?6:0;
 const proof=requireAgreement(await independentRead(domain,'EURC finalized source revert',async c=>{
  const [tx,receipt,finalized]=await Promise.all([c.getTransaction({hash}),c.getTransactionReceipt({hash}),c.getBlock({blockTag:'finalized'})]);
  if(!tx.to||tx.hash.toLowerCase()!==hash.toLowerCase()||receipt.transactionHash.toLowerCase()!==hash.toLowerCase()||receipt.status!=='reverted'||tx.blockHash!==receipt.blockHash||tx.nonce!==entry.row.nonce||finalized.number===null||receipt.blockNumber>finalized.number||receipt.logs.length)throw Error('Original reverted source transaction not uniquely finalized');
  assertExactEurcPlannedCall(expected,{chainId:expected.chainId,from:tx.from,to:tx.to,data:tx.input,value:tx.value});
  const block=await c.getBlock({blockNumber:receipt.blockNumber});
  if(block.hash!==receipt.blockHash)throw Error('Reverted transaction receipt not canonical');
  return {hash:hash.toLowerCase(),blockHash:receipt.blockHash,blockNumber:receipt.blockNumber.toString()};
 },30000));
 if(storage.getItem(key(id,action))!==entry.raw)throw Error('Reverted EURC reservation changed during verification');
 return proof;
}
