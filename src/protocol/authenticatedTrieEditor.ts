import {fromRlp,toRlp,keccak256,type Hex} from 'viem';
import {verifySecureTrieProof} from './stateTrieProof';
type Node=Hex|Node[];
type Witness={key:Hex;proof:readonly Hex[]};
const valid=(x:Hex)=>/^0x(?:[0-9a-f]{2})+$/i.test(x);
const lower=(x:Hex)=>x.toLowerCase() as Hex;
// Replaces values of existing proven leaves only. Insertion, deletion,
// branch collapse and all unproven paths are deliberately unsupported.
export function createAuthenticatedTrieEditor(initialRoot:Hex,witnesses:readonly Witness[]){
 if(!/^0x[0-9a-f]{64}$/i.test(initialRoot)||witnesses.length>256)throw Error('Invalid trie editor scope');
 const db=new Map<Hex,Hex>(),known=new Set<Hex>();
 let root=lower(initialRoot),writes=0;
 for(const w of witnesses){
  const key=lower(w.key);
  if(known.has(key)||verifySecureTrieProof(root,key,w.proof)===null)throw Error('Duplicate or absent trie edit path');
  known.add(key);
  for(const raw of w.proof){const n=lower(raw);db.set(keccak256(n),n);}
 }
 const save=(n:Node[])=>{const raw=toRlp(n),hash=keccak256(raw);db.set(hash,raw);return {raw,hash};};
 function ref(n:Node[]):Node{const {raw,hash}=save(n);return raw.length<66?n:hash;}
 function load(r:Node,rootNode:boolean):Node[]{
  if(Array.isArray(r)){if(toRlp(r).length>=66)throw Error('Oversized inline node');return r;}
  const raw=db.get(lower(r));
  if(!raw||(!rootNode&&raw.length<66)||keccak256(raw)!==lower(r))throw Error('Unavailable authenticated trie node');
  const n=fromRlp(raw,'hex') as Node;
  if(!Array.isArray(n)||toRlp(n)!==raw)throw Error('Invalid trie node');
  return n;
 }
 function edit(r:Node,path:string,offset:number,value:Hex,depth:number):Node[]{
  if(depth>128)throw Error('Trie edit depth limit');
  const n=[...load(r,depth===0)];
  if(n.length===17){
   if(offset===path.length){if(typeof n[16]!=='string'||n[16]==='0x')throw Error('Absent branch value');n[16]=value;}
   else{const i=parseInt(path[offset],16);if(n[i]==='0x')throw Error('Absent branch path');n[i]=ref(edit(n[i],path,offset+1,value,depth+1));}
   return n;
  }
  if(n.length!==2||typeof n[0]!=='string')throw Error('Invalid compact node');
  const raw=n[0].slice(2),flag=parseInt(raw[0],16),segment=raw.slice(flag&1?1:2);
  if(!raw.length||flag>3||(!(flag&1)&&raw[1]!=='0')||!path.startsWith(segment,offset))throw Error('Unavailable compact path');
  const next=offset+segment.length;
  if(flag&2){if(next!==path.length||typeof n[1]!=='string'||n[1]==='0x')throw Error('Absent leaf');n[1]=value;}
  else{if(!segment.length||n[1]==='0x')throw Error('Invalid extension');n[1]=ref(edit(n[1],path,next,value,depth+1));}
  return n;
 }
 return {get root(){return root;},replace(key:Hex,value:Hex){
  const k=lower(key);if(!known.has(k)||!valid(value)||value.length>65538||writes>=512)throw Error('Unsupported trie edit');
  const n=edit(root,keccak256(k).slice(2),0,lower(value),0);root=save(n).hash;writes++;return root;
 }};
}
