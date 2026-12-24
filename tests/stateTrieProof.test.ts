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
