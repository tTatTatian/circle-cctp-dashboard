import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sha256,concatHex,type Hex} from 'viem';
import {sszMerkleize,sszBitlist,fullBeaconBodyRoot,verifyFullBeaconBody} from '../src/protocol/beaconBodySsz';
const z=('0x'+'00'.repeat(32)) as Hex;
test('sparse SSZ roots match explicit zero padding',()=>{
 const h=sha256(concatHex([z,z]));assert.equal(sszMerkleize([z],4),sha256(concatHex([h,h])));
 assert.equal(sszMerkleize([],4),sha256(concatHex([h,h])));
 assert.throws(()=>sszMerkleize([z,z],1));
});
test('SSZ bitlist terminator is excluded and length mixed in',()=>{
 assert.equal(sszBitlist('0x01',256),sha256(concatHex([z,z])));
 assert.notEqual(sszBitlist('0x03',256),sszBitlist('0x02',256));
 assert.throws(()=>sszBitlist('0x00',256));assert.throws(()=>sszBitlist('0x04',1));
});
test('reject unknown forks and missing body',()=>{
 assert.throws(()=>fullBeaconBodyRoot({},'unknown'));assert.throws(()=>verifyFullBeaconBody({version:'fulu',data:{message:{body:{}}}},z));
});
