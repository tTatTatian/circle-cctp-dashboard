import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requireCorroboration,validateEurcSettlementRecord} from '../src/protocol/cctpxAuthenticatedSettlement';
import type {TransferRecord} from '../src/protocol/lifecycle';
const hex=(n:string)=>'0x'+n.repeat(64);
const o={blockHash:hex('a'),messageHash:hex('b'),proofHash:hex('c')};
test('settlement needs two matching complete observations',()=>{
 assert.deepEqual(requireCorroboration([o,{...o}]),o);
 for(const items of [[],[o],[o,{...o,blockHash:hex('d')}],[o,{...o,messageHash:hex('d')}],[o,{...o,proofHash:hex('d')}],[{...o,proofHash:'bad'},{...o,proofHash:'bad'}]])assert.throws(()=>requireCorroboration(items));
});
test('settlement scope is finalized-evidence bidirectional Base Ethereum EURC only',()=>{
 const r:TransferRecord={id:'x',state:'recovery-required',sourceTx:hex('1'),destinationTx:hex('2')};
 const saved={route:{asset:'EURC',protocol:'CCTPX',source:6,destination:0,speed:'SLOW'},review:{wallet:'0x'+'1'.repeat(40),recipient:'0x'+'2'.repeat(40),amount:'1.5'}};
 assert.equal(validateEurcSettlementRecord(r,JSON.stringify(saved)).intent.amount,'1.5');
 for(const invalid of [{...r,state:'settled' as const},{...r,destinationTx:undefined},{...r,sourceTx:'bad'}])assert.throws(()=>validateEurcSettlementRecord(invalid,JSON.stringify(saved)));
 const reverse=validateEurcSettlementRecord(r,JSON.stringify({...saved,route:{...saved.route,source:0,destination:6}}));
 assert.equal(reverse.intent.source,0);assert.equal(reverse.intent.destination,6);
 for(const route of [{...saved.route,asset:'USDC'},{...saved.route,source:0,destination:0},{...saved.route,source:1,destination:6},{...saved.route,source:6,destination:1},{...saved.route,speed:'unknown'}])assert.throws(()=>validateEurcSettlementRecord(r,JSON.stringify({...saved,route})));
});
