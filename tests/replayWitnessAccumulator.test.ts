import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,toHex,toRlp,type Hex} from 'viem';
import {mergeReplayWitnessBatches} from '../src/protocol/replayWitnessAccumulator';
import {createReplayStateView} from '../src/protocol/replayStateView';
const address='0x0000000000000000000000000000000000000001' as const;
const absent='0x0000000000000000000000000000000000000002' as const;
const unknown='0x0000000000000000000000000000000000000003' as const;
const slot=toHex(7n,{size:32}),other=toHex(8n,{size:32}),missing=toHex(9n,{size:32}),code='0x6000' as const;
const leaf=(k:Hex,v:Hex)=>toRlp([('0x20'+keccak256(k).slice(2)) as Hex,v]);
const storageLeaf=leaf(slot,toRlp('0x03')),storageHash=keccak256(storageLeaf),codeHash=keccak256(code);
const accountLeaf=leaf(address,toRlp(['0x01','0x02',storageHash,codeHash])),root=keccak256(accountLeaf);
const base={address,accountProof:[accountLeaf],storageHash,codeHash,nonce:'0x1',balance:'0x2'};
const p1={code,proof:{...base,storageProof:[{key:slot,value:'0x3',proof:[storageLeaf]}]}};
const p2={code,proof:{...base,storageProof:[{key:other,value:'0x0',proof:[storageLeaf]}]}};
const p3={code:'0x' as const,proof:{address:absent,accountProof:[accountLeaf],storageHash:keccak256('0x80'),codeHash:keccak256('0x'),nonce:'0x0',balance:'0x0',storageProof:[]}};
test('merges complementary slot proofs without losing earlier authenticated evidence',()=>{
 const r=mergeReplayWitnessBatches(root,[{selected:[{address,slots:[slot]}],entries:[p1]},{selected:[{address,slots:[other]},{address:absent,slots:[]}],entries:[p2,p3]}]);
 assert.equal(r.selectedComplete,true);assert.equal(r.verifiedAccounts,2);assert.equal(r.authorization,false);
 const state=createReplayStateView(root,r.entries);
 assert.equal(state.getStorage(address,slot),3n);assert.equal(state.getStorage(address,other),0n);
 assert.equal(state.getStorage(absent,missing),0n);assert.equal(state.getCode(address),code);
});
test('empty later run never erases evidence, missing slots remain unknown',()=>{
 const r=mergeReplayWitnessBatches(root,[{selected:[{address,slots:[slot]}],entries:[p1]},{selected:[{address,slots:[other]}],entries:[]}]);
 assert.equal(r.verifiedAccounts,1);assert.equal(r.selectedComplete,false);assert.deepEqual(r.coverage[0].missingSlots,[other]);
 const state=createReplayStateView(root,r.entries);
 assert.throws(()=>state.getStorage(address,other),/Missing authenticated storage/);
 assert.throws(()=>state.getAccount(unknown),/Missing authenticated account/);
 assert.throws(()=>state.putStorage(address,other,1n));assert.throws(()=>state.putStorage(absent,slot,1n));
});
test('rejects wrong root and corrupted constituent even with an earlier valid witness',()=>{
 assert.throws(()=>mergeReplayWitnessBatches(keccak256('0x80'),[{selected:[{address,slots:[slot]}],entries:[p1]}]));
 assert.throws(()=>mergeReplayWitnessBatches(root,[{selected:[{address,slots:[slot]}],entries:[p1]},{selected:[{address,slots:[other]}],entries:[{...p2,code:'0x6001'}]}]));
});
test('transaction overlay supports nested checkpoint rollback without altering original state',()=>{
 const state=createReplayStateView(root,[p1]);state.checkpoint();state.putStorage(address,slot,9n);state.putBalanceNonce(address,5n,2n);
 state.checkpoint();state.putStorage(address,slot,11n);state.commit();assert.equal(state.getStorage(address,slot),11n);
 assert.equal(state.getOriginalStorage(address,slot),3n);state.revert();assert.equal(state.getStorage(address,slot),3n);assert.equal(state.getAccount(address).balance,2n);
 assert.throws(()=>state.revert());assert.equal(state.executionReplayed,false);
});
