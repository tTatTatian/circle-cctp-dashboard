import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,toHex,toRlp,type Hex} from 'viem';
import {createAuthenticatedTrieEditor} from '../src/protocol/authenticatedTrieEditor';
import {deriveExistingAccountStateRoot} from '../src/protocol/authenticatedStateRoot';
const address='0x0000000000000000000000000000000000000001' as const;
const slot=toHex(7n,{size:32}),other=toHex(8n,{size:32}),code='0x6000' as const;
const leaf=(k:Hex,v:Hex)=>toRlp([('0x20'+keccak256(k).slice(2)) as Hex,v]);
const storageLeaf=leaf(slot,toRlp('0x03')),storageHash=keccak256(storageLeaf),codeHash=keccak256(code);
const accountLeaf=leaf(address,toRlp(['0x01','0x02',storageHash,codeHash])),root=keccak256(accountLeaf);
const entry={code,proof:{address,accountProof:[accountLeaf],storageHash,codeHash,nonce:'0x1',balance:'0x2',storageProof:[{key:slot,value:'0x3',proof:[storageLeaf]},{key:other,value:'0x0',proof:[storageLeaf]}]}};
test('authenticated storage and account change matches an independently rebuilt singleton trie',()=>{
 const newRoot=keccak256(leaf(slot,toRlp('0x09')));
 const expected=keccak256(leaf(address,toRlp(['0x02','0x05',newRoot,codeHash])));
 const r=deriveExistingAccountStateRoot(root,[entry],[{address,nonce:2n,balance:5n,storage:[{slot,value:9n}]}]);
 assert.equal(r.stateRoot,expected);assert.equal(r.authorization,false);assert.equal(r.executionReplayed,false);
 assert.equal(deriveExistingAccountStateRoot(root,[entry],[{address,storage:[{slot,value:3n}]}]).stateRoot,root);
});
test('existing-leaf changes preserve siblings and are reversible',()=>{
 const k1=slot;let k2=other;while(keccak256(k1)[2]===keccak256(k2)[2])k2=toHex(BigInt(k2)+1n,{size:32});
 const branch=(v1:Hex,v2:Hex)=>{const b:(Hex|Hex[])[]=Array(17).fill('0x');const nodes=[k1,k2].map((k,i)=>[('0x3'+keccak256(k).slice(3)) as Hex,i===0?v1:v2]);for(let i=0;i<2;i++)b[parseInt(keccak256([k1,k2][i])[2],16)]=keccak256(toRlp(nodes[i]));return {raw:toRlp(b),nodes:nodes.map(n=>toRlp(n))};};
 const a=branch('0x01','0x02'),expected=branch('0xaa','0xbb');
 const original=keccak256(a.raw);
 const edit=createAuthenticatedTrieEditor(original,[{key:k1,proof:[a.raw,a.nodes[0]]},{key:k2,proof:[a.raw,a.nodes[1]]}]);
 edit.replace(k1,'0xaa');edit.replace(k2,'0xbb');assert.equal(edit.root,keccak256(expected.raw));
 edit.replace(k1,'0x01');edit.replace(k2,'0x02');assert.equal(edit.root,original);
});
test('rejects missing paths, zero slot changes, duplicate edits and forged proofs',()=>{
 assert.throws(()=>deriveExistingAccountStateRoot(root,[entry],[{address,storage:[{slot:other,value:5n}]}]));
 assert.throws(()=>deriveExistingAccountStateRoot(root,[entry],[{address,storage:[{slot,value:0n}]}]));
 assert.throws(()=>deriveExistingAccountStateRoot(root,[entry],[{address},{address}]));
 assert.throws(()=>createAuthenticatedTrieEditor(keccak256('0x80'),[{key:slot,proof:[storageLeaf]}]));
 const edit=createAuthenticatedTrieEditor(storageHash,[{key:slot,proof:[storageLeaf]}]);assert.throws(()=>edit.replace(other,'0x01'));
});
