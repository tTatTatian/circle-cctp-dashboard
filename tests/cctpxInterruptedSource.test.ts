import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requireMatchingSource} from '../src/protocol/cctpxVerifiedSource';
import {isFinalizedApproval} from '../src/protocol/cctpxInterruptedSource';
import {cctpxServiceAddresses} from '../src/protocol/cctpxDecoder';
import {encodeFunctionData,parseAbi,type Address,type Hex,type PublicClient} from 'viem';
const hash=(n:string)=>('0x'+n.repeat(64)) as Hex;
const token=('0x'+'1'.repeat(40)) as Address,wallet=('0x'+'2'.repeat(40)) as Address,manager=('0x'+'3'.repeat(40)) as Address;
const source={sourceTx:hash('a'),blockHash:hash('b'),messageHash:hash('c'),sourceCallHash:hash('d'),sourceKind:'contract' as const};
test('hash-only agreement cannot recover an interrupted source',()=>{
 assert.equal(requireMatchingSource([source,{...source}]),source);
 for(const rows of [[source],[source,{...source,blockHash:hash('e')}],[source,{...source,sourceCallHash:hash('e')}],[source,{...source,messageHash:hash('e')}],[source,{...source,sourceKind:'direct' as const}]])assert.throws(()=>requireMatchingSource(rows));
});
const approval=(spender:Address)=>({from:wallet,to:token,hash:hash('a'),blockHash:hash('b'),input:encodeFunctionData({abi:parseAbi(['function approve(address spender,uint256 amount) returns (bool)']),functionName:'approve',args:[spender,100n]})});
const client=(finalized:bigint,status='success')=>({getTransactionReceipt:async()=>({transactionHash:hash('a'),blockHash:hash('b'),blockNumber:100n,status}),getBlock:async (args:{blockTag?:string})=>({number:args.blockTag==='finalized'?finalized:100n,hash:hash('b')})}) as unknown as PublicClient;
test('batch approval must be exact, intended and finalized before it can be ignored',async()=>{
 for(const spender of [manager,cctpxServiceAddresses.mainnet])assert.equal(await isFinalizedApproval(client(100n),hash('a'),approval(spender),wallet,token,manager),true);
 await assert.rejects(()=>isFinalizedApproval(client(99n),hash('a'),approval(manager),wallet,token,manager),/Unconfirmed/);
 await assert.rejects(()=>isFinalizedApproval(client(100n,'reverted'),hash('a'),approval(manager),wallet,token,manager),/Unconfirmed/);
 await assert.rejects(()=>isFinalizedApproval(client(100n),hash('a'),approval(wallet),wallet,token,manager),/spender/);
 await assert.rejects(()=>isFinalizedApproval(client(100n),hash('a'),{...approval(manager),from:manager},wallet,token,manager),/Unsupported/);
});
