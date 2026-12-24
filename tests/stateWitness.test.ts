import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,toRlp,toHex,type Hex} from 'viem';
import {verifyStateWitness} from '../src/protocol/stateWitness';
const address='0x0000000000000000000000000000000000000001' as const;
const slot=toHex(4n,{size:32}), absent=toHex(5n,{size:32});
const leaf=(key:Hex,value:Hex)=>toRlp([('0x20'+keccak256(key).slice(2)) as Hex,value]);
const storageLeaf=leaf(slot,toRlp('0x02'));
const storageHash=keccak256(storageLeaf),codeHash=keccak256('0x');
const accountLeaf=leaf(address,toRlp(['0x','0x01',storageHash,codeHash]));
const root=keccak256(accountLeaf);
const witness={address,accountProof:[accountLeaf],storageHash,codeHash,nonce:0,balance:1n,storageProof:[{key:slot,value:2n,proof:[storageLeaf]},{key:absent,value:0n,proof:[storageLeaf]}]};
test('state witness verifies inclusion and exclusion without granting authorization',()=>{
 const result=verifyStateWitness(root,address,[slot,absent],witness);
 assert.deepEqual(result.values,[{slot,value:2n},{slot:absent,value:0n}]);
 assert.equal(result.verifiedAgainstSuppliedRoot,true);
 assert.equal(result.consensusAuthenticated,false);
 assert.equal(result.executionAuthorized,false);
});
test('state witness rejects altered account and storage evidence',()=>{
 for(const invalid of [
 {...witness,balance:2n},
 {...witness,nonce:1},
 {...witness,codeHash:keccak256('0x01')},
 {...witness,storageHash:keccak256('0x01')},
 {...witness,storageProof:[{...witness.storageProof[0],value:3n},witness.storageProof[1]]},
 {...witness,storageProof:[{...witness.storageProof[0],proof:[]},witness.storageProof[1]]},
 {...witness,storageProof:[witness.storageProof[0],witness.storageProof[0]]}
 ])assert.throws(()=>verifyStateWitness(root,address,[slot,absent],invalid));
 assert.throws(()=>verifyStateWitness(root,address,[slot,slot],witness));
 assert.throws(()=>verifyStateWitness(keccak256('0x01'),address,[slot,absent],witness));
});
