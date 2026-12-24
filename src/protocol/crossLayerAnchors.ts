import {concatHex,keccak256,sha256,toHex,type Hex} from 'viem';
import {reconstructHeader,verifyRpcBlockTransactions} from './blockCommitmentEvidence';
import {indexedTrieRoot} from './indexedTrieRoot';
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Expected object');return v as Obj;};
const hex=(v:unknown,n:number):Hex=>{if(typeof v!=='string'||!/^0x[0-9a-f]*$/i.test(v)||v.length!==2+n*2)throw Error('Invalid fixed bytes');return v.toLowerCase() as Hex;};
const num=(v:unknown):bigint=>{if(typeof v!=='string'||!(/^(0|[1-9][0-9]*)$/.test(v)||/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(v)))throw Error('Invalid integer');return BigInt(v);};
const zero=(n:number)=>('0x'+'00'.repeat(n)) as Hex;
const pair=(a:Hex,b:Hex)=>sha256(concatHex([a,b]));
const uint64=(v:unknown):Hex=>{
 let x=num(v);if(x>=1n<<64n)throw Error('uint64 overflow');
 let out='0x';for(let i=0;i<8;i++){out+=(x&255n).toString(16).padStart(2,'0');x>>=8n;}
 return (out+'00'.repeat(24)) as Hex;
};
export function beaconHeaderRoot(value:unknown):Hex{
 const h=obj(value),leaves=[uint64(h.slot),uint64(h.proposer_index),hex(h.parent_root,32),hex(h.state_root,32),hex(h.body_root,32),zero(32),zero(32),zero(32)];
 return pair(pair(pair(leaves[0],leaves[1]),pair(leaves[2],leaves[3])),pair(pair(leaves[4],leaves[5]),pair(leaves[6],leaves[7])));
}
export function ethereumBeaconSlot(timestamp:bigint):bigint{
 const delta=timestamp-1606824023n;if(delta<0n||delta%12n!==0n)throw Error('Not an Ethereum beacon slot');return delta/12n;
}
export function verifyBeaconLink(block:unknown,next:unknown,headerResponse:unknown,beaconResponse:unknown){
 const b=obj(block),n=obj(next),execution=reconstructHeader(b),successor=reconstructHeader(n);
 if(successor.height!==execution.height+1n||successor.parentHash!==execution.hash)throw Error('Execution successor mismatch');
 const headerData=obj(obj(headerResponse).data),header=obj(obj(headerData.header).message);
 const root=beaconHeaderRoot(header);
 if(root!==hex(headerData.root,32)||root!==hex(n.parentBeaconBlockRoot,32)||hex(header.parent_root,32)!==hex(b.parentBeaconBlockRoot,32)||num(header.slot)!==ethereumBeaconSlot(num(b.timestamp)))throw Error('Beacon header link mismatch');
 const message=obj(obj(obj(beaconResponse).data).message),payload=obj(obj(message.body).execution_payload);
 if(num(message.slot)!==num(header.slot)||num(message.proposer_index)!==num(header.proposer_index)||hex(message.parent_root,32)!==hex(header.parent_root,32)||hex(message.state_root,32)!==hex(header.state_root,32))throw Error('Beacon block/header metadata mismatch');
 if(hex(payload.block_hash,32)!==execution.hash||hex(payload.parent_hash,32)!==execution.parentHash||hex(payload.state_root,32)!==execution.stateRoot||hex(payload.receipts_root,32)!==execution.receiptsRoot||num(payload.block_number)!==execution.height||num(payload.timestamp)!==num(b.timestamp))throw Error('Beacon execution payload mismatch');
 if(!Array.isArray(payload.transactions)||payload.transactions.some(t=>typeof t!=='string'||!/^0x(?:[0-9a-f]{2})+$/i.test(t)))throw Error('Invalid beacon transactions');
 if(indexedTrieRoot(payload.transactions as Hex[])!==execution.transactionsRoot)throw Error('Beacon payload transaction root mismatch');
 // Header root is reconstructed; full beacon body SSZ and validator signatures are not verified.
 return {beaconHeaderRoot:root,slot:num(header.slot),executionHash:execution.hash,successorHash:successor.hash,headerLinkVerified:true as const,payloadTransactionsVerified:true as const,beaconBodyRootVerified:false as const,consensusAuthenticated:false as const,authorization:false as const};
}
export function baseL1Origin(block:unknown,fullBlock:unknown){
 const b=obj(block),full=obj(fullBlock),l2=reconstructHeader(b);
 verifyRpcBlockTransactions(b,full,6);
 if(!Array.isArray(full.transactions)||full.transactions.length===0)throw Error('L1 attributes deposit absent');
 const t=obj(full.transactions[0]);
 if(num(t.type)!==126n||hex(t.from,20)!=='0xdeaddeaddeaddeaddeaddeaddeaddeaddead0001'||hex(t.to,20)!=='0x4200000000000000000000000000000000000015'||num(t.value)!==0n||num(t.mint??'0x0')!==0n||num(t.gas)!==1000000n||(t.isSystemTx??false)!==false)throw Error('Unexpected L1 attributes envelope');
 const input=t.input;if(typeof input!=='string'||!/^0x(?:[0-9a-f]{2})+$/i.test(input))throw Error('Invalid attributes calldata');
 const selector=input.slice(0,10).toLowerCase(),length=({'0x440a5e20':164,'0x098999be':176,'0x3db6be2b':178} as Record<string,number>)[selector];
 if(!length||input.length!==2+length*2)throw Error('Unsupported L1 attributes format');
 const field=(start:number,end:number)=>('0x'+input.slice(2+start*2,2+end*2)) as Hex;
 const sequence=BigInt(field(12,20)),timestamp=BigInt(field(20,28)),height=BigInt(field(28,36)),baseFee=BigInt(field(36,68)),hash=hex(field(100,132),32);
 const sourceHash=keccak256(concatHex([toHex(1n,{size:32}),keccak256(concatHex([hash,toHex(sequence,{size:32})]))]));
 if(sourceHash!==hex(t.sourceHash,32)||timestamp>num(b.timestamp))throw Error('L1 attributes source commitment mismatch');
 return {l2Hash:l2.hash,hash,height,timestamp,baseFee,sequence,sourceHash,selector,transactionRootVerified:true as const,authorization:false as const};
}
export function verifyBaseOriginHeader(origin:ReturnType<typeof baseL1Origin>,l1:unknown){
 const b=obj(l1),header=reconstructHeader(b);
 if(header.hash!==origin.hash||header.height!==origin.height||num(b.timestamp)!==origin.timestamp||num(b.baseFeePerGas)!==origin.baseFee)throw Error('L1 origin header mismatch');
 return {originHash:header.hash,originHeaderVerified:true as const,l1DerivationReplayed:false as const,consensusAuthenticated:false as const,authorization:false as const};
}
export function baseOutputRoot(block:unknown,messagePasserStorageRoot:Hex){
 const b=obj(block),header=reconstructHeader(b),storage=hex(messagePasserStorageRoot,32);
 // Scope: post-Isthmus Base fixture. This field must match the independently verified account witness.
 if(hex(b.withdrawalsRoot,32)!==storage)throw Error('Message passer root differs from header');
 return {outputRoot:keccak256(concatHex([zero(32),header.stateRoot,storage,header.hash])),blockHash:header.hash,l1CommitmentVerified:false as const,authorization:false as const};
}
