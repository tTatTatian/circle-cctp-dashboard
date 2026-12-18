import test from 'node:test';
import assert from 'node:assert/strict';
import type {PublicClient,Hex,Address} from 'viem';
import {inspectCanonicalCctpxIntent} from '../src/protocol/cctpxCanonicalIntent';
const hash=('0x'+'11'.repeat(32)) as Hex;
const wallet=('0x'+'22'.repeat(20)) as Address;
const input={hash,chainId:8453,environment:'mainnet' as const,intent:{wallet,recipient:wallet,amount:'1',source:6,destination:0},registry:{tokenId:hash,decimals:6},transmitter:wallet};
function client(finalized:bigint,code:Hex|undefined){
 return {getChainId:async()=>8453,getTransaction:async()=>({hash,blockHash:hash,from:wallet}),getTransactionReceipt:async()=>({transactionHash:hash,blockHash:hash,status:'success',blockNumber:100n}),getBlock:async(args:{blockTag?:string})=>({hash,number:args.blockTag==='finalized'?finalized:100n}),getCode:async()=>code} as unknown as PublicClient;
}
test('rejects source receipt above finalized head',async()=>{
 await assert.rejects(()=>inspectCanonicalCctpxIntent(client(99n,undefined),input),/not finalized/);
});
test('rejects contract-code sender before direct calldata authorization',async()=>{
 await assert.rejects(()=>inspectCanonicalCctpxIntent(client(100n,'0x6000'),input),/separate authorization/);
});
