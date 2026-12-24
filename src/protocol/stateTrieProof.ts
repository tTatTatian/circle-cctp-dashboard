import {fromRlp,toRlp,keccak256,type Hex} from 'viem';
type Node=Hex|Node[];
const emptyRoot=keccak256('0x80');
const bytes=(x:Hex)=>x.slice(2).toLowerCase();
const eq=(a:Hex,b:Hex)=>a.toLowerCase()===b.toLowerCase();
export function verifySecureTrieProof(root:Hex,key:Hex,proof:readonly Hex[]):Hex|null{
 if(!/^0x[0-9a-f]{64}$/i.test(root)||!/^0x(?:[0-9a-f]{2})+$/i.test(key)||proof.length>128||proof.some(p=>!/^0x(?:[0-9a-f]{2})+$/i.test(p)||p.length>65538))throw Error('Invalid trie proof envelope');
 if(eq(root,emptyRoot)&&proof.length===0)return null;
 const path=bytes(keccak256(key));let offset=0,index=0;let reference:Node=root;
 const finish=(value:Hex|null)=>{if(index!==proof.length)throw Error('Unused proof nodes');return value;};
 for(let depth=0;depth<128;depth++){
 let node:Node;
 if(Array.isArray(reference)){if(toRlp(reference).length>=66)throw Error('Oversized embedded node');node=reference;}
 else{
 if(reference.length!==66||index>=proof.length)throw Error('Missing hashed node');
 const raw=proof[index++];if(!eq(keccak256(raw),reference))throw Error('Trie hash mismatch');
 node=fromRlp(raw,'hex') as Node;if(!eq(toRlp(node),raw))throw Error('Noncanonical RLP');
 }
 if(!Array.isArray(node))throw Error('Invalid trie node');
 if(node.length===17){
 if(offset===path.length){const v=node[16];if(typeof v!=='string')throw Error('Invalid branch value');return finish(v==='0x'?null:v);}
 reference=node[parseInt(path[offset++],16)];if(reference==='0x')return finish(null);continue;
 }
 if(node.length!==2||typeof node[0]!=='string')throw Error('Invalid compact node');
 const compact=bytes(node[0]);const flag=parseInt(compact[0],16);
 if(!compact.length||flag>3||(!(flag&1)&&compact[1]!=='0'))throw Error('Invalid compact path');
 const segment=compact.slice(flag&1?1:2);const leaf=Boolean(flag&2);
 if(!leaf&&!segment.length)throw Error('Empty extension');
 if(!path.startsWith(segment,offset))return finish(null);
 offset+=segment.length;
 if(leaf){if(typeof node[1]!=='string'||node[1]==='0x')throw Error('Invalid leaf value');return finish(offset===path.length?node[1]:null);}
 reference=node[1];if(reference==='0x')throw Error('Empty extension child');
 }
 throw Error('Trie proof depth exceeded');
}
