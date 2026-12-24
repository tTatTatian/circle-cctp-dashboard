import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keccak256,toRlp,type Hex} from 'viem';
import {indexedTrieRoot} from '../src/protocol/indexedTrieRoot';
import {encodeModernReceipt,reconstructHeader,verifyBlockReceipts,verifyRawBlockTransactions,verifyRpcBlockTransactions,encodeRpcTransaction} from '../src/protocol/blockCommitmentEvidence';
const zero=(n:number)=>('0x'+'00'.repeat(n)) as Hex;
test('indexed trie empty, singleton and two entries against explicit RLP nodes',()=>{
 assert.equal(indexedTrieRoot([]),keccak256('0x80'));
 assert.equal(indexedTrieRoot(['0x01']),keccak256(toRlp(['0x2080','0x01'])));
 const branch:Array<Hex|Hex[]>=Array(17).fill('0x');
 branch[8]=['0x30','0x01'];branch[0]=['0x31','0x02'];
 assert.equal(indexedTrieRoot(['0x01','0x02']),keccak256(toRlp(branch)));
});
const tx=toRlp(['0x01','0x01','0x01',zero(20),'0x','0x','0x1b','0x01','0x01']);
const hash=keccak256(tx);
const receipt={type:'0x0',status:'0x1',cumulativeGasUsed:'0x1',logsBloom:zero(256),logs:[],transactionHash:hash,blockNumber:'0x1',transactionIndex:'0x0'};
const receiptsRoot=indexedTrieRoot([encodeModernReceipt(receipt,0)]);
const transactionsRoot=indexedTrieRoot([tx]);
const header=[zero(32),zero(32),zero(20),zero(32),transactionsRoot,receiptsRoot,zero(256),'0x','0x01','0x01','0x01','0x01','0x',zero(32),zero(8),'0x01'];
const block={parentHash:header[0],sha3Uncles:header[1],miner:header[2],stateRoot:header[3],transactionsRoot,receiptsRoot,logsBloom:header[6],difficulty:'0x0',number:'0x1',gasLimit:'0x1',gasUsed:'0x1',timestamp:'0x1',extraData:'0x',mixHash:header[13],nonce:header[14],baseFeePerGas:'0x1',hash:keccak256(toRlp(header)),transactions:[hash]};
const fullReceipt={...receipt,blockHash:block.hash};
test('header and receipt commitments bind supplied root, not consensus or execution',()=>{
 const result=verifyBlockReceipts(block,[fullReceipt],0,hash);
 assert.equal(result.header.hash,block.hash);assert.equal(result.index,0);assert.equal(result.receiptRootVerified,true);
 assert.equal(result.transactionListVerified,false);assert.equal(result.consensusAuthenticated,false);assert.equal(result.authorization,false);
 assert.throws(()=>reconstructHeader({...block,stateRoot:keccak256('0x01')}));
 assert.throws(()=>verifyBlockReceipts(block,[{...fullReceipt,status:'0x0'}],0,hash));
 assert.throws(()=>verifyBlockReceipts(block,[{...fullReceipt,transactionIndex:'0x1'}],0,hash));
 assert.throws(()=>verifyBlockReceipts(block,[],0,hash));
});
test('typed post-Canyon deposit receipt includes both extra fields',()=>{
 const r={...receipt,type:'0x7e',depositNonce:'0x2',depositReceiptVersion:'0x1'};
 assert.equal(encodeModernReceipt(r,6),'0x7e'+toRlp(['0x01','0x01',zero(256),[],'0x02','0x01']).slice(2));
 assert.throws(()=>encodeModernReceipt(r,0));assert.throws(()=>encodeModernReceipt({...r,depositReceiptVersion:'0x2'},6));
});
test('raw transaction evidence verifies the ordered trie and rejects modification',()=>{
 const raw=toRlp([header,[['0x01','0x01','0x01',zero(20),'0x','0x','0x1b','0x01','0x01']],[]]);
 assert.equal(verifyRawBlockTransactions(raw,block).transactionRootVerified,true);
 assert.throws(()=>verifyRawBlockTransactions(toRlp([header,[['0x02']],[]]),block));
});

test('RPC transaction reconstruction verifies every hash and the transaction root',()=>{
 const rpc={type:'0x0',nonce:'0x1',gasPrice:'0x1',gas:'0x1',to:zero(20),value:'0x0',input:'0x',v:'0x1b',r:('0x'+'00'.repeat(31)+'01'),s:'0x1',blockHash:block.hash,blockNumber:'0x1',transactionIndex:'0x0',hash};
 assert.equal(encodeRpcTransaction(rpc,0),tx);
 assert.equal(verifyRpcBlockTransactions(block,{...block,transactions:[rpc]},0).transactionRootVerified,true);
 assert.throws(()=>verifyRpcBlockTransactions(block,{...block,transactions:[{...rpc,value:'0x1'}]},0));
 const deposit={type:'0x7e',sourceHash:zero(32),from:zero(20),to:null,mint:'0x0',value:'0x0',gas:'0x1',isSystemTx:false,input:'0x'};
 assert.equal(encodeRpcTransaction(deposit,6),'0x7e'+toRlp([zero(32),zero(20),'0x','0x','0x','0x01','0x','0x']).slice(2));
 assert.throws(()=>encodeRpcTransaction(deposit,0));
});
