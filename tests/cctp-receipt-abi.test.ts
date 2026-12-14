import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAbi,encodeEventTopics,encodeAbiParameters,decodeEventLog} from 'viem';
import {readFileSync} from 'node:fs';
test('reconciliation decodes Circle V2 four-topic MessageReceived',()=>{
 const source=readFileSync('src/protocol/testnetReconciliation.ts','utf8');
 const declaration=source.match(/event MessageReceived\([^']+\)/)?.[0];
 assert.ok(declaration);
 const abi=parseAbi([declaration as 'event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)']);
 const nonce=('0x'+'11'.repeat(32)) as `0x${string}`;
 const sender=('0x'+'22'.repeat(32)) as `0x${string}`;
 const topics=encodeEventTopics({abi,eventName:'MessageReceived',args:{caller:'0x0000000000000000000000000000000000000001',nonce,finalityThresholdExecuted:2000}});
 const data=encodeAbiParameters([{type:'uint32'},{type:'bytes32'},{type:'bytes'}],[6,sender,'0x1234']);
 assert.equal(topics.length,4);
 const decoded=decodeEventLog({abi,data,topics:topics as [`0x${string}`,... `0x${string}`[]]});
 assert.equal(decoded.args.nonce,nonce);
 assert.equal(decoded.args.finalityThresholdExecuted,2000);
 assert.equal(decoded.args.messageBody,'0x1234');
});
