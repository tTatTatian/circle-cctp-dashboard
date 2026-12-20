import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PublicClient,Hex} from 'viem';
import {inspectCctpxDestinationWithFallback} from '../src/protocol/cctpxDestinationReceipt';
const hash=('0x'+'11'.repeat(32)) as Hex;
const blockHash=('0x'+'22'.repeat(32)) as Hex;
const alternate=('0x'+'33'.repeat(32)) as Hex;
function mock(options:{missing?:boolean;chainId?:number;blockHash?:Hex;finalized?:bigint}={}):PublicClient{
 const h=options.blockHash??blockHash;
 return {getChainId:async()=>options.chainId??1,getTransactionReceipt:async()=>{if(options.missing)throw Error('Missing receipt');return {transactionHash:hash,status:'success',blockNumber:10n,blockHash:h};},getBlock:async()=>({hash:h,number:options.finalized??20n})} as unknown as PublicClient;
}
const input={hash,chainId:1};
test('destination fallback retains read-only evidence after missing receipt',async()=>{
 const result=await inspectCctpxDestinationWithFallback([mock({missing:true}),mock()],input);
 assert.equal(result.successfulObservations,1);
 assert.equal(result.unresolvedObservations,1);
 assert.equal(result.settlementVerified,false);
 assert.equal(result.retryAuthorized,false);
});
test('all missing receipts remain unresolved',async()=>{
 await assert.rejects(inspectCctpxDestinationWithFallback([mock({missing:true})],input),/unresolved/);
});
test('conflicting canonical observations fail closed',async()=>{
 await assert.rejects(inspectCctpxDestinationWithFallback([mock(),mock({blockHash:alternate})],input),/Conflicting/);
});
test('wrong chain and unfinalized receipt cannot authorize recovery',async()=>{
 await assert.rejects(inspectCctpxDestinationWithFallback([mock({chainId:8453}),mock({finalized:9n})],input),/unresolved/);
});
