import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Hex} from 'viem';
import {assertCctpxSourceMessage} from '../src/protocol/cctpxSourceMessageBinding';
import {cctpxServiceAddresses} from '../src/protocol/cctpxDecoder';
const wallet='0x'+'11'.repeat(20),recipient='0x'+'22'.repeat(20),tokenId='0x'+'33'.repeat(32);
const t={sender:wallet,recipient,tokenId,amount:1000000n,source:6,destination:0,minFinalityThreshold:2000};
const word=(n:bigint,bytes:number)=>n.toString(16).padStart(bytes*2,'0');
const service='0'.repeat(24)+cctpxServiceAddresses.mainnet.slice(2).toLowerCase();
const msg=('0x'+word(1n,4)+word(6n,4)+word(0n,4)+word(0n,32)+service+service+word(0n,32)+word(2000n,4)+word(0n,4)+'8b99e90a0000000000000002'+tokenId.slice(2)+word(t.amount,32)+word(0n,32)+word(0n,32)+'00000000140000001400000000'+wallet.slice(2)+recipient.slice(2)) as Hex;
test('source message binds all immutable transfer fields',()=>{
 assert.equal(assertCctpxSourceMessage(msg,t,'mainnet').amount,t.amount);
 for(const mismatch of [{source:0},{destination:6},{minFinalityThreshold:1000},{amount:2n},{recipient:wallet},{sender:recipient},{tokenId:'0x'+'44'.repeat(32)}])assert.throws(()=>assertCctpxSourceMessage(msg,{...t,...mismatch},'mainnet'));
 assert.throws(()=>assertCctpxSourceMessage(msg,t,'testnet'));
});
