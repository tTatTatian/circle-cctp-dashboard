import {concatHex,sha256,type Hex} from 'viem';
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid SSZ object');return v as Obj;};
const zero=('0x'+'00'.repeat(32)) as Hex;
const hash=(a:Hex,b:Hex)=>sha256(concatHex([a,b]));
function data(v:unknown,n?:number):Uint8Array{
 if(typeof v!=='string'||!/^0x(?:[0-9a-f]{2})*$/i.test(v)||(n!==undefined&&v.length!==2+2*n)||v.length>67108866)throw Error('Invalid SSZ byte data');
 return Uint8Array.from(v.slice(2).match(/../g)??[],x=>parseInt(x,16));
}
const hex=(bytes:Uint8Array):Hex=>('0x'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')) as Hex;
function uint(v:unknown,n=8):Uint8Array{
 if(typeof v!=='string'||!/^(0|[1-9][0-9]*)$/.test(v))throw Error('Invalid SSZ uint');
 let x=BigInt(v);if(x>=1n<<BigInt(n*8))throw Error('SSZ uint overflow');
 const out=new Uint8Array(n);for(let i=0;i<n;i++){out[i]=Number(x&255n);x>>=8n;}return out;
}
const chunks=(v:Uint8Array):Hex[]=>{const out:Hex[]=[];for(let i=0;i<v.length;i+=32){const c=new Uint8Array(32);c.set(v.subarray(i,i+32));out.push(hex(c));}return out;};
export function sszMerkleize(roots:readonly Hex[],limit=roots.length):Hex{
 if(!Number.isSafeInteger(limit)||limit<1||limit>2**25||roots.length>limit||roots.some(r=>!/^0x[0-9a-f]{64}$/i.test(r)))throw Error('Invalid SSZ Merkle limit');
 let level=[...roots],z=zero;
 let width=1;while(width<limit)width*=2;
 for(let depth=width;depth>1;depth/=2){
  const next:Hex[]=[];for(let i=0;i<level.length;i+=2)next.push(hash(level[i],level[i+1]??z));
  level=next;z=hash(z,z);
 }
 return level[0]??z;
}
const mix=(root:Hex,length:number)=>hash(root,hex(uint(String(length),32)));
const integer=(v:unknown,n=8)=>chunks(uint(v,n))[0];
const fixed=(v:unknown,n:number)=>sszMerkleize(chunks(data(v,n)),Math.ceil(n/32));
const bytesList=(v:unknown,limit:number)=>{const b=data(v);if(b.length>limit)throw Error('SSZ bytes list exceeds limit');return mix(sszMerkleize(chunks(b),Math.ceil(limit/32)),b.length);};
const container=(...roots:Hex[])=>sszMerkleize(roots);
function array(v:unknown,max:number):unknown[]{if(!Array.isArray(v)||v.length>max)throw Error('SSZ list exceeds limit or malformed');return v;}
const list=(v:unknown,max:number,fn:(x:unknown)=>Hex)=>{const a=array(v,max);return mix(sszMerkleize(a.map(fn),max),a.length);};
const vector=(v:unknown,n:number,fn:(x:unknown)=>Hex)=>{const a=array(v,n);if(a.length!==n)throw Error('SSZ vector length mismatch');return sszMerkleize(a.map(fn),n);};
function uintList(v:unknown,max:number):Hex{
 const a=array(v,max),b=new Uint8Array(a.length*8);a.forEach((x,i)=>b.set(uint(x),i*8));return mix(sszMerkleize(chunks(b),Math.ceil(max/4)),a.length);
}
export function sszBitlist(v:unknown,max:number):Hex{
 const b=data(v);if(!b.length||b.length>Math.ceil((max+1)/8)||b[b.length-1]===0)throw Error('Invalid SSZ bitlist');
 let high=7;while(!(b[b.length-1]&(1<<high)))high--;
 const length=(b.length-1)*8+high;if(length>max)throw Error('SSZ bitlist limit');
 b[b.length-1]^=1<<high;
 return mix(sszMerkleize(chunks(b.subarray(0,Math.ceil(length/8))),Math.ceil(max/256)),length);
}
const checkpoint=(v:unknown)=>{const x=obj(v);return container(integer(x.epoch),fixed(x.root,32));};
const attData=(v:unknown)=>{const x=obj(v);return container(integer(x.slot),integer(x.index),fixed(x.beacon_block_root,32),checkpoint(x.source),checkpoint(x.target));};
const header=(v:unknown)=>{const x=obj(v);return container(integer(x.slot),integer(x.proposer_index),fixed(x.parent_root,32),fixed(x.state_root,32),fixed(x.body_root,32));};
const signedHeader=(v:unknown)=>{const x=obj(v);return container(header(x.message),fixed(x.signature,96));};
const indexedAtt=(v:unknown)=>{const x=obj(v);return container(uintList(x.attesting_indices,131072),attData(x.data),fixed(x.signature,96));};
const attestation=(v:unknown)=>{const x=obj(v);return container(sszBitlist(x.aggregation_bits,131072),attData(x.data),fixed(x.signature,96),fixed(x.committee_bits,8));};
const depositData=(v:unknown)=>{const x=obj(v);return container(fixed(x.pubkey,48),fixed(x.withdrawal_credentials,32),integer(x.amount),fixed(x.signature,96));};
const withdrawal=(v:unknown)=>{const x=obj(v);return container(integer(x.index),integer(x.validator_index),fixed(x.address,20),integer(x.amount));};
const payload=(v:unknown)=>{const x=obj(v);return container(fixed(x.parent_hash,32),fixed(x.fee_recipient,20),fixed(x.state_root,32),fixed(x.receipts_root,32),fixed(x.logs_bloom,256),fixed(x.prev_randao,32),integer(x.block_number),integer(x.gas_limit),integer(x.gas_used),integer(x.timestamp),bytesList(x.extra_data,32),integer(x.base_fee_per_gas,32),fixed(x.block_hash,32),list(x.transactions,2**20,t=>bytesList(t,2**30)),list(x.withdrawals,16,withdrawal),integer(x.blob_gas_used),integer(x.excess_blob_gas));};
const executionRequests=(v:unknown)=>{const x=obj(v);return container(
 list(x.deposits,8192,v=>{const d=obj(v);return container(fixed(d.pubkey,48),fixed(d.withdrawal_credentials,32),integer(d.amount),fixed(d.signature,96),integer(d.index));}),
 list(x.withdrawals,16,v=>{const w=obj(v);return container(fixed(w.source_address,20),fixed(w.validator_pubkey,48),integer(w.amount));}),
 list(x.consolidations,2,v=>{const c=obj(v);return container(fixed(c.source_address,20),fixed(c.source_pubkey,48),fixed(c.target_pubkey,48));})
 );};
export function fullBeaconBodyRoot(body:unknown,version:string):Hex{
 if(version!=='electra'&&version!=='fulu')throw Error('Unsupported beacon fork: '+version);
 const x=obj(body),eth=obj(x.eth1_data),sync=obj(x.sync_aggregate);
 return container(fixed(x.randao_reveal,96),container(fixed(eth.deposit_root,32),integer(eth.deposit_count),fixed(eth.block_hash,32)),fixed(x.graffiti,32),
 list(x.proposer_slashings,16,v=>{const s=obj(v);return container(signedHeader(s.signed_header_1),signedHeader(s.signed_header_2));}),
 list(x.attester_slashings,1,v=>{const s=obj(v);return container(indexedAtt(s.attestation_1),indexedAtt(s.attestation_2));}),
 list(x.attestations,8,attestation),
 list(x.deposits,16,v=>{const d=obj(v);return container(vector(d.proof,33,r=>fixed(r,32)),depositData(d.data));}),
 list(x.voluntary_exits,16,v=>{const s=obj(v),m=obj(s.message);return container(container(integer(m.epoch),integer(m.validator_index)),fixed(s.signature,96));}),
 container(fixed(sync.sync_committee_bits,64),fixed(sync.sync_committee_signature,96)),payload(x.execution_payload),
 list(x.bls_to_execution_changes,16,v=>{const s=obj(v),m=obj(s.message);return container(container(integer(m.validator_index),fixed(m.from_bls_pubkey,48),fixed(m.to_execution_address,20)),fixed(s.signature,96));}),
 list(x.blob_kzg_commitments,4096,v=>fixed(v,48)),executionRequests(x.execution_requests));
}
export function verifyFullBeaconBody(response:unknown,expectedBodyRoot:Hex){
 const x=obj(response),body=obj(obj(x.data).message).body;
 const actual=fullBeaconBodyRoot(body,String(x.version));
 if(actual.toLowerCase()!==expectedBodyRoot.toLowerCase())throw Error('Full beacon body root mismatch');
 return {beaconBodyRootVerified:true as const,bodyRoot:actual,fork:String(x.version),consensusAuthenticated:false as const,authorization:false as const};
}
