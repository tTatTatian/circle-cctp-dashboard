import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {reconstructHeader,verifyRpcBlockTransactions} from '../src/protocol/blockCommitmentEvidence';
import {mergeReplayWitnessBatches} from '../src/protocol/replayWitnessAccumulator';
import {createReplayStateView} from '../src/protocol/replayStateView';
import {normalizeAccesses,parseWitnessProof,type WitnessAccess,type WitnessEntry} from '../src/protocol/replayWitnessBundle';
const fixtures=[
 {domain:0,target:'0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0',blockHash:'0x33bda3ebc929c95683a80de01fb5ccab841ad425624bdc925b42ec0d2a60da57',parentHash:'0x37d122339efb35a9889090d524f14e0066b3902692fa60edbbe03a547bee28f0'},
 {domain:6,target:'0xdc0e9aeaa49902f940013cc31d2ca62302ad0ebdfc9c61fe413a7776c102707b',blockHash:'0xbca58da54b4756753b5055d3483b1f7489a0290e48e01dc2296211546685eb4c',parentHash:'0x3a58666bcacd23b6cbb2a2daba88ab23d263888c5d703c2aed181abaa60cf291'}
] as const;
const dirs=process.argv.slice(2);if(!dirs.length||dirs.length>8)throw Error('Expected one to eight evidence directories');
const output='replay-witness-accumulated';mkdirSync(output,{recursive:true});
for(const f of fixtures){
 const batches:{selected:WitnessAccess[];entries:WitnessEntry[]}[]=[];
 let anchor:{block:unknown;parent:unknown;fullBlock:unknown;root:ReturnType<typeof reconstructHeader>['stateRoot'];index:number}|undefined;
 for(const dir of dirs){
  const path=dir+'/'+f.domain+'.json';if(!existsSync(path))continue;
  const raw=readFileSync(path,'utf8');if(raw.length>32000000)throw Error('Artifact size exceeded');
  const a=JSON.parse(raw),header=reconstructHeader(a.block),parent=reconstructHeader(a.parent);
  if(header.hash!==f.blockHash||parent.hash!==f.parentHash||header.parentHash!==parent.hash||parent.height+1n!==header.height||!Number.isSafeInteger(a.report.targetIndex)||a.block.transactions[a.report.targetIndex]!==f.target||a.report.target!==f.target||a.report.domain!==f.domain)throw Error('Artifact fixture identity mismatch');
  if(a.fullBlock!==null&&a.fullBlock!==undefined)verifyRpcBlockTransactions(a.block,a.fullBlock,f.domain);
  if(!anchor||(!anchor.fullBlock&&a.fullBlock))anchor={block:a.block,parent:a.parent,fullBlock:a.fullBlock??null,root:parent.stateRoot,index:a.report.targetIndex};
  if(!Array.isArray(a.selected)||!Array.isArray(a.entries))throw Error('Artifact witnesses missing');
  // Previously accumulated artifacts can contain partially acquired slots.
  // Reconstruct the acquired selector from each raw proof while preserving the
  // original desired selector in a separate empty batch; no claimed report is trusted.
  const wanted=normalizeAccesses(a.selected),byAddress=new Map(wanted.map(x=>[x.address,new Set(x.slots)]));
  const acquired=a.entries.map((e:WitnessEntry)=>{const p=parseWitnessProof(e.proof);const slots=p.storageProof.map(s=>s.key),expected=byAddress.get(p.address);if(!expected||slots.some(k=>!expected.has(k)))throw Error('Unrequested artifact witness');return {address:p.address,slots};});
  if(new Set(acquired.map((a:WitnessAccess)=>a.address)).size!==acquired.length)throw Error('Duplicate artifact witness');
  batches.push({selected:wanted,entries:[]},{selected:acquired,entries:a.entries});
 }
 if(!anchor){console.log(JSON.stringify({domain:f.domain,artifactAvailable:false,authorization:false}));continue;}
 const result=mergeReplayWitnessBatches(anchor.root,batches);
 const state=createReplayStateView(anchor.root,result.entries);
 for(const entry of result.entries){
  const p=parseWitnessProof(entry.proof);state.getAccount(p.address);state.getCode(p.address);for(const s of p.storageProof)state.getStorage(p.address,s.key);
 }
 const report={domain:f.domain,target:f.target,blockHash:f.blockHash,parentHash:f.parentHash,parentStateRoot:anchor.root,targetIndex:anchor.index,transactionRootVerified:!!anchor.fullBlock,sourceArtifacts:batches.length/2,selectedAccounts:result.selected.length,verifiedAccounts:result.verifiedAccounts,selectedSlots:result.selected.reduce((n,a)=>n+a.slots.length,0),verifiedSlots:result.entries.reduce((n,e)=>n+parseWitnessProof(e.proof).storageProof.length,0),selectedComplete:result.selectedComplete,missing:result.coverage.filter(a=>!a.accountVerified||a.missingSlots.length),accessCompletenessVerified:false,consensusAuthenticated:false,executionReplayed:false,authorization:false};
 writeFileSync(output+'/'+f.domain+'.json',JSON.stringify({report,block:anchor.block,parent:anchor.parent,fullBlock:anchor.fullBlock,selected:result.selected,entries:result.entries},null,2));console.log(JSON.stringify(report));
}
