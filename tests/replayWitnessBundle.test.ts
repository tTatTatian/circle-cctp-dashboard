import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,toHex,toRlp,type Hex} from 'viem';
import {verifyReplayBundle,verifyReplayAccount,traceAccessHints,verifyPartialReplayBundle} from '../src/protocol/replayWitnessBundle';
const address='0x0000000000000000000000000000000000000001' as const;
const absent='0x0000000000000000000000000000000000000002' as const;
const slot=toHex(7n,{size:32}),code='0x6000' as const;
const leaf=(k:Hex,v:Hex)=>toRlp([('0x20'+keccak256(k).slice(2)) as Hex,v]);
const storageLeaf=leaf(slot,toRlp('0x03')),storageHash=keccak256(storageLeaf),codeHash=keccak256(code);
const accountLeaf=leaf(address,toRlp(['0x01','0x02',storageHash,codeHash])),root=keccak256(accountLeaf);
const proof={address,accountProof:[accountLeaf],storageHash,codeHash,nonce:'0x1',balance:'0x2',storageProof:[{key:slot,value:'0x3',proof:[storageLeaf]}]};
const absentProof={address:absent,accountProof:[accountLeaf],storageHash:keccak256('0x80'),codeHash:keccak256('0x'),nonce:'0x0',balance:'0x0',storageProof:[{key:slot,value:'0x0',proof:[]}]};
test('witness bundle verifies present and absent accounts without declaring execution',()=>{
 const result=verifyReplayBundle(root,[{address,slots:[slot]},{address:absent,slots:[slot]}],[{proof,code},{proof:absentProof,code:'0x'}]);
 assert.equal(result.accounts[0].values[0].value,3n);assert.equal(result.accounts[1].present,false);
 assert.equal(result.accessCompletenessVerified,false);assert.equal(result.executionReplayed,false);assert.equal(result.authorization,false);
});
test('rejects missing duplicate wrong-root altered-code and forged absent-account evidence',()=>{
 const access={address,slots:[slot]},entry={proof,code};
 assert.throws(()=>verifyReplayBundle(root,[access],[]));
 assert.throws(()=>verifyReplayBundle(root,[access],[entry,entry]));
 assert.throws(()=>verifyReplayAccount(root,access,{...entry,code:'0x6001'}));
 assert.throws(()=>verifyReplayAccount(keccak256('0x80'),access,entry));
 assert.throws(()=>verifyReplayAccount(root,{address:absent,slots:[slot]},{proof:{...absentProof,balance:'0x1'},code:'0x'}));
 assert.throws(()=>verifyReplayAccount(root,{address:absent,slots:[slot]},{proof:{...absentProof,storageProof:[{key:slot,value:'0x1',proof:[]}]},code:'0x'}));
});
test('trace access hints ignore claimed values and validate slots',()=>{
 assert.deepEqual(traceAccessHints({[address]:{balance:'0xffff',storage:{[slot]:'0xffff'}}}),[{address,slots:[slot]}]);
 assert.throws(()=>traceAccessHints({[address]:{storage:{bad:'0x1'}}}));
});

test('partially collected bundles remain verifiable and report precise missing accounts',()=>{
 const access=[{address,slots:[slot]},{address:absent,slots:[slot]}];
 const entry={proof,code};
 assert.deepEqual(verifyPartialReplayBundle(root,access,[entry]).missing,[absent]);
 assert.equal(verifyPartialReplayBundle(root,access,[entry]).selectedComplete,false);
 assert.throws(()=>verifyPartialReplayBundle(root,access,[entry,entry]));
 assert.throws(()=>verifyPartialReplayBundle(root,[access[1]],[entry]));
});
