import {keccak256,toHex,type Hex} from 'viem';
import {verifySecureTrieProof} from './stateTrieProof';
import {verifyStateWitness} from './stateWitness';

const emptyTrie=keccak256('0x80'),emptyCode=keccak256('0x');
const hex=(x:unknown,bytes?:number):Hex=>{
 if(typeof x!=='string'||!/^0x(?:[0-9a-f]{2})*$/i.test(x)||(bytes!==undefined&&x.length!==2+2*bytes))throw Error('Invalid witness bytes');
 return x.toLowerCase() as Hex;
};
const quantity=(x:unknown):bigint=>{
 if(typeof x!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(x))throw Error('Invalid witness quantity');
 return BigInt(x);
};
const object=(x:unknown):Record<string,unknown>=>{
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid witness object');
 return x as Record<string,unknown>;
};
const nodes=(x:unknown):Hex[]=>{
 if(!Array.isArray(x)||x.length>128)throw Error('Invalid witness node count');
 return x.map(v=>hex(v));
};
export type WitnessAccess={address:Hex;slots:Hex[]};
export type WitnessEntry={proof:unknown;code:Hex};
export function parseWitnessProof(raw:unknown){
 const p=object(raw);
 if(!Array.isArray(p.storageProof)||p.storageProof.length>256)throw Error('Invalid witness storage count');
 return {address:hex(p.address,20),accountProof:nodes(p.accountProof),storageHash:hex(p.storageHash,32),codeHash:hex(p.codeHash,32),nonce:quantity(p.nonce),balance:quantity(p.balance),storageProof:p.storageProof.map(v=>{
  const s=object(v);return {key:toHex(quantity(s.key),{size:32}),value:quantity(s.value),proof:nodes(s.proof)};
 })};
}
export function normalizeAccesses(input:readonly WitnessAccess[]):WitnessAccess[]{
 const map=new Map<Hex,Set<Hex>>();
 for(const a of input){
  const address=hex(a.address,20),slots=map.get(address)??new Set<Hex>();
  for(const s of a.slots)slots.add(hex(s,32));
  map.set(address,slots);
 }
 if(map.size>256||[...map.values()].some(s=>s.size>256))throw Error('Witness access envelope exceeds bounds');
 return [...map].sort(([a],[b])=>a.localeCompare(b)).map(([address,slots])=>({address,slots:[...slots].sort()}));
}
// Trace output is only an untrusted access hint, never evidence of complete execution.
export function traceAccessHints(raw:unknown):WitnessAccess[]{
 return normalizeAccesses(Object.entries(object(raw)).map(([address,value])=>{
  const entry=object(value);
  return {address:hex(address,20),slots:Object.keys(entry.storage===undefined?{}:object(entry.storage)).map(s=>hex(s,32))};
 }));
}
export function verifyReplayAccount(root:Hex,access:WitnessAccess,entry:WitnessEntry){
 const [a]=normalizeAccesses([access]),p=parseWitnessProof(entry.proof),code=hex(entry.code);
 if(code.length>200000||p.address!==a.address||p.storageProof.length!==a.slots.length)throw Error('Account witness identity or bounds mismatch');
 const present=verifySecureTrieProof(root,a.address,p.accountProof)!==null;
 if(present){
  const verified=verifyStateWitness(root,a.address,a.slots,p);
  if(keccak256(code)!==verified.codeHash)throw Error('Witness bytecode hash mismatch');
  return {address:a.address,present:true,nonce:p.nonce,balance:p.balance,code,values:verified.values};
 }
 if(p.nonce!==0n||p.balance!==0n||p.storageHash!==emptyTrie||p.codeHash!==emptyCode||code!=='0x')throw Error('Invalid absent account');
 const values=a.slots.map(slot=>{
  const matches=p.storageProof.filter(s=>s.key===slot);
  if(matches.length!==1||matches[0].value!==0n||verifySecureTrieProof(emptyTrie,slot,matches[0].proof)!==null)throw Error('Invalid absent account storage');
  return {slot,value:0n};
 });
 return {address:a.address,present:false,nonce:0n,balance:0n,code,values};
}
export function verifyReplayBundle(root:Hex,accesses:readonly WitnessAccess[],entries:readonly WitnessEntry[]){
 const wanted=normalizeAccesses(accesses);
 const byAddress=new Map<Hex,WitnessEntry>();
 for(const e of entries){const address=parseWitnessProof(e.proof).address;if(byAddress.has(address))throw Error('Duplicate account witness');byAddress.set(address,e);}
 if(byAddress.size!==wanted.length)throw Error('Incomplete account witness bundle');
 const accounts=wanted.map(a=>{const e=byAddress.get(a.address);if(!e)throw Error('Missing account witness');return verifyReplayAccount(root,a,e);});
 return {accounts,verifiedAgainstSuppliedRoot:true as const,accessCompletenessVerified:false as const,consensusAuthenticated:false as const,executionReplayed:false as const,authorization:false as const};
}

export function verifyPartialReplayBundle(root:Hex,accesses:readonly WitnessAccess[],entries:readonly WitnessEntry[]){
 const wanted=normalizeAccesses(accesses),byAddress=new Map(wanted.map(a=>[a.address,a]));
 const seen=new Set<Hex>();
 for(const e of entries){
  const address=parseWitnessProof(e.proof).address,access=byAddress.get(address);
  if(!access||seen.has(address))throw Error('Unexpected or duplicate account witness');
  verifyReplayAccount(root,access,e);seen.add(address);
 }
 return {verifiedAccounts:seen.size,missing:wanted.filter(a=>!seen.has(a.address)).map(a=>a.address),selectedComplete:wanted.length>0&&seen.size===wanted.length,accessCompletenessVerified:false as const,consensusAuthenticated:false as const,executionReplayed:false as const,authorization:false as const};
}
