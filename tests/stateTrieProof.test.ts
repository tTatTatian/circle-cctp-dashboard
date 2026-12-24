import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,toRlp,type Hex} from 'viem';
import {verifySecureTrieProof} from '../src/protocol/stateTrieProof';
const key='0x1234' as const;
const leaf=toRlp([('0x20'+keccak256(key).slice(2)) as Hex,'0x01']);
const root=keccak256(leaf);
test('secure trie leaf inclusion and divergent key exclusion',()=>{
 assert.equal(verifySecureTrieProof(root,key,[leaf]),'0x01');
 assert.equal(verifySecureTrieProof(root,'0x1235',[leaf]),null);
 assert.equal(verifySecureTrieProof(keccak256('0x80'),key,[]),null);
});
test('reject tampered root, node, missing node and surplus proof',()=>{
 assert.throws(()=>verifySecureTrieProof(keccak256('0x01'),key,[leaf]));
 assert.throws(()=>verifySecureTrieProof(root,key,[toRlp([('0x20'+keccak256(key).slice(2)) as Hex,'0x02'])]));
 assert.throws(()=>verifySecureTrieProof(root,key,[]));
 assert.throws(()=>verifySecureTrieProof(root,key,[leaf,leaf]));
});
test('reject invalid compact flags and empty extension',()=>{
 for(const node of [toRlp(['0x40','0x01']),toRlp(['0x00',root]),toRlp(['0x21','0x01'])]){
 assert.throws(()=>verifySecureTrieProof(keccak256(node),key,[node]));
 }
});

test('verify extension followed by an embedded branch and leaf',()=>{
 const path=keccak256(key).slice(2);
 const child=['0x3'+path.slice(63),'0x01'] as Hex[];
 const branch:Array<Hex|Hex[]>=Array(17).fill('0x');
 branch[parseInt(path[62],16)]=child;
 branch[(parseInt(path[62],16)+1)%16]=['0x3'+path.slice(63),'0x02'];
 const branchRaw=toRlp(branch);
 assert.ok(branchRaw.length<66);
 const rootNode=toRlp([('0x00'+path.slice(0,62)) as Hex,branch]);
 assert.equal(verifySecureTrieProof(keccak256(rootNode),key,[rootNode]),'0x01');
 assert.equal(verifySecureTrieProof(keccak256(rootNode),'0x1235',[rootNode]),null);
 assert.throws(()=>verifySecureTrieProof(keccak256(rootNode),key,[rootNode,branchRaw]));
});
test('verify hashed branch child and missing branch exclusion',()=>{
 const path=keccak256(key).slice(2);
 const child=toRlp([('0x3'+path.slice(1)) as Hex,'0x01']);
 const branch:Hex[]=Array(17).fill('0x');
 branch[parseInt(path[0],16)]=keccak256(child);
 const raw=toRlp(branch), root=keccak256(raw);
 assert.equal(verifySecureTrieProof(root,key,[raw,child]),'0x01');
 let absent='0x1235' as Hex;
 for(let i=0;keccak256(absent)[2]===path[0];i++)absent=('0x'+(0x1236+i).toString(16).padStart(4,'0')) as Hex;
 assert.equal(verifySecureTrieProof(root,absent,[raw]),null);
 assert.throws(()=>verifySecureTrieProof(root,key,[raw]));
});
