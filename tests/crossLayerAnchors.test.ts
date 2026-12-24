import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sha256,concatHex,type Hex} from 'viem';
import {beaconHeaderRoot,ethereumBeaconSlot,baseOutputRoot} from '../src/protocol/crossLayerAnchors';
const zero=('0x'+'00'.repeat(32)) as Hex;
test('SSZ beacon header root, zero vector and uint64 bounds',()=>{
 const p=sha256(concatHex([zero,zero])),q=sha256(concatHex([p,p])),r=sha256(concatHex([q,q]));
 const header={slot:'0',proposer_index:'0',parent_root:zero,state_root:zero,body_root:zero};
 assert.equal(beaconHeaderRoot(header),r);
 assert.notEqual(beaconHeaderRoot({...header,slot:'1'}),r);
 assert.throws(()=>beaconHeaderRoot({...header,slot:'18446744073709551616'}));
 assert.throws(()=>beaconHeaderRoot({...header,body_root:'0x'}));
});
test('Ethereum genesis slot arithmetic rejects unaligned timestamps',()=>{
 assert.equal(ethereumBeaconSlot(1606824023n),0n);
 assert.equal(ethereumBeaconSlot(1606824035n),1n);
 assert.throws(()=>ethereumBeaconSlot(1606824036n));
});
test('Base output root rejects an incomplete header',()=>assert.throws(()=>baseOutputRoot({withdrawalsRoot:zero},zero)));
