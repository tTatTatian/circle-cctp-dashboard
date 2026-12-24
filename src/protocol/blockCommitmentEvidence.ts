import {fromRlp,keccak256,toRlp,type Hex} from 'viem';
import {indexedTrieRoot} from './indexedTrieRoot';
type Obj=Record<string,unknown>;
type Node=Hex|Node[];
const object=(v:unknown):Obj=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Expected object');return v as Obj;};
const bytes=(v:unknown,n?:number):Hex=>{if(typeof v!=='string'||!/^0x(?:[0-9a-f]{2})*$/i.test(v)||(n!==undefined&&v.length!==2+2*n))throw Error('Invalid bytes');return v.toLowerCase() as Hex;};
const quantity=(v:unknown):bigint=>{if(typeof v!=='string'||!/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(v))throw Error('Invalid quantity');return BigInt(v);};
const integer=(v:unknown):Hex=>{const n=quantity(v);return n===0n?'0x':('0x'+n.toString(16).padStart(Math.ceil(n.toString(16).length/2)*2,'0')) as Hex;};
const eq=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
export function reconstructHeader(block:unknown){
 const b=object(block);
 const fields:Hex[]=[bytes(b.parentHash,32),bytes(b.sha3Uncles,32),bytes(b.miner,20),bytes(b.stateRoot,32),bytes(b.transactionsRoot,32),bytes(b.receiptsRoot,32),bytes(b.logsBloom,256),integer(b.difficulty),integer(b.number),integer(b.gasLimit),integer(b.gasUsed),integer(b.timestamp),bytes(b.extraData),bytes(b.mixHash,32),bytes(b.nonce,8)];
 const optional:[string,(x:unknown)=>Hex][]=[['baseFeePerGas',integer],['withdrawalsRoot',x=>bytes(x,32)],['blobGasUsed',integer],['excessBlobGas',integer],['parentBeaconBlockRoot',x=>bytes(x,32)],['requestsHash',x=>bytes(x,32)]];
 let missing=false;
 for(const [key,encode] of optional){if(b[key]===undefined||b[key]===null){missing=true;continue;}if(missing)throw Error('Unsupported header field sequence');fields.push(encode(b[key]));}
 if(!eq(keccak256(toRlp(fields)),bytes(b.hash,32)))throw Error('Header hash mismatch or unsupported fork');
 return {hash:bytes(b.hash,32),parentHash:fields[0],stateRoot:fields[3],transactionsRoot:fields[4],receiptsRoot:fields[5],height:quantity(b.number),fields};
}
export function encodeModernReceipt(receipt:unknown,domain:0|6):Hex{
 const r=object(receipt),type=quantity(r.type??'0x0'),status=quantity(r.status);
 if(status!==0n&&status!==1n)throw Error('Invalid receipt status');
 if(![0n,1n,2n,3n,4n].includes(type)&&!(domain===6&&type===126n))throw Error('Unsupported receipt type');
 if(!Array.isArray(r.logs))throw Error('Missing receipt logs');
 const logs=r.logs.map(x=>{const log=object(x);if(!Array.isArray(log.topics)||log.topics.length>4)throw Error('Invalid topics');return [bytes(log.address,20),log.topics.map(t=>bytes(t,32)),bytes(log.data)];});
 const fields:Node[]=[integer(r.status),integer(r.cumulativeGasUsed),bytes(r.logsBloom,256),logs];
 // Only modern post-Canyon deposits are supported by this fixture verifier.
 if(type===126n){if(quantity(r.depositReceiptVersion)!==1n)throw Error('Unsupported deposit receipt version');fields.push(integer(r.depositNonce),integer(r.depositReceiptVersion));}
 const encoded=toRlp(fields);
 return type===0n?encoded:('0x'+type.toString(16).padStart(2,'0')+encoded.slice(2)) as Hex;
}
export function verifyBlockReceipts(block:unknown,receipts:unknown,domain:0|6,target:Hex){
 const b=object(block),header=reconstructHeader(b);
 if(!Array.isArray(b.transactions)||!Array.isArray(receipts)||receipts.length!==b.transactions.length||receipts.length>8192)throw Error('Incomplete block receipts');
 const hashes=b.transactions.map(t=>bytes(t,32));
 if(new Set(hashes).size!==hashes.length)throw Error('Duplicate transaction hash');
 const index=hashes.findIndex(h=>eq(h,target));
 if(index<0)throw Error('Target transaction absent');
 const values=receipts.map((r,i)=>{
  const x=object(r);
  if(!eq(bytes(x.transactionHash,32),hashes[i])||!eq(bytes(x.blockHash,32),header.hash)||quantity(x.blockNumber)!==header.height||quantity(x.transactionIndex)!==BigInt(i))throw Error('Receipt index or block mismatch');
  return encodeModernReceipt(x,domain);
 });
 if(!eq(indexedTrieRoot(values),header.receiptsRoot))throw Error('Receipt root mismatch');
 return {headerHashVerified:true as const,receiptRootVerified:true as const,transactionListVerified:false as const,consensusAuthenticated:false as const,executionReplayed:false as const,authorization:false as const,index,header};
}
export function verifyRawBlockTransactions(raw:Hex,block:unknown){
 const header=reconstructHeader(block),b=object(block);
 if(raw.length>67108866)throw Error('Raw block exceeds diagnostic limit');
 const decoded=fromRlp(raw,'hex') as Node;
 if(!Array.isArray(decoded)||decoded.length<3||!Array.isArray(decoded[0])||!Array.isArray(decoded[1])||!eq(toRlp(decoded),raw))throw Error('Invalid raw block RLP');
 if(!eq(keccak256(toRlp(decoded[0])),header.hash))throw Error('Raw block header mismatch');
 const txs=decoded[1].map(x=>Array.isArray(x)?toRlp(x):bytes(x));
 if(!Array.isArray(b.transactions)||txs.length!==b.transactions.length||txs.some((tx,i)=>!eq(keccak256(tx),bytes((b.transactions as unknown[])[i],32))))throw Error('Raw transaction list mismatch');
 if(!eq(indexedTrieRoot(txs),header.transactionsRoot))throw Error('Transaction root mismatch');
 return {transactionRootVerified:true as const,consensusAuthenticated:false as const,executionReplayed:false as const,authorization:false as const};
}
