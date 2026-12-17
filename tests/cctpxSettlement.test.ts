import test from 'node:test';
import assert from 'node:assert/strict';
import type {PublicClient,Hex} from 'viem';
import {inspectCctpxSettlement} from '../src/protocol/cctpxSettlement';
const unavailable=new Proxy({},{get(){throw new Error('Unexpected RPC access');}}) as PublicClient;
const hash=('0x'+'11'.repeat(32)) as Hex;
const wallet='0x'+'22'.repeat(20);
for(const [source,destination] of [[6,6],[99,0],[0,99],[26,6]]){
 test('settlement rejects unverified route '+source+' to '+destination,async()=>{
 await assert.rejects(inspectCctpxSettlement(unavailable,unavailable,{intent:{source,destination,wallet,recipient:wallet,amount:'1'},sourceTx:hash,destinationTx:hash,message:'0x',attestation:'0x',expectedDelivery:1000000n}),/Unverified chain mapping/);
 });
}
