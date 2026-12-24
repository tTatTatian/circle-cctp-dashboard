import {readFileSync} from 'node:fs';
import {reconstructHeader,verifyRpcBlockTransactions} from '../src/protocol/blockCommitmentEvidence';
import {parseWitnessProof,verifyReplayAccount,type WitnessEntry} from '../src/protocol/replayWitnessBundle';
import {deriveExistingAccountStateRoot} from '../src/protocol/authenticatedStateRoot';
const fixtures=[{domain:0,block:'0x33bda3ebc929c95683a80de01fb5ccab841ad425624bdc925b42ec0d2a60da57',parent:'0x37d122339efb35a9889090d524f14e0066b3902692fa60edbbe03a547bee28f0'},{domain:6,block:'0xbca58da54b4756753b5055d3483b1f7489a0290e48e01dc2296211546685eb4c',parent:'0x3a58666bcacd23b6cbb2a2daba88ab23d263888c5d703c2aed181abaa60cf291'}] as const;
for(const f of fixtures){
 const path='archived-witnesses/replay-witness-accumulated/'+f.domain+'.json',raw=readFileSync(path,'utf8');
 if(raw.length>32000000)throw Error('Artifact exceeds bound');
 const a=JSON.parse(raw),header=reconstructHeader(a.block),parent=reconstructHeader(a.parent);
 if(header.hash!==f.block||parent.hash!==f.parent||header.parentHash!==parent.hash||parent.height+1n!==header.height||!a.fullBlock||!verifyRpcBlockTransactions(a.block,a.fullBlock,f.domain).transactionRootVerified)throw Error('Wrong fixture commitment');
 const entries=a.entries as WitnessEntry[];
 const candidates=entries.flatMap(e=>{
  const p=parseWitnessProof(e.proof),v=verifyReplayAccount(parent.stateRoot,{address:p.address,slots:p.storageProof.map(s=>s.key)},e);
  if(!v.present||v.nonce===0n&&v.balance===0n&&v.code==='0x')return [];
  const slot=p.storageProof.find(s=>s.value>0n&&s.value<(1n<<256n)-1n);
  return slot?[{address:p.address,slot:slot.key,value:slot.value}]:[];
 });
 if(!candidates.length){console.log(JSON.stringify({domain:f.domain,available:false,authorization:false}));continue;}
 const chosen=candidates.slice(0,8);
 const noop=deriveExistingAccountStateRoot(parent.stateRoot,entries,chosen.map(c=>({address:c.address,storage:[{slot:c.slot,value:c.value}]})));
 if(noop.stateRoot!==parent.stateRoot)throw Error('No-op edit altered committed state root');
 const changes=chosen.map(c=>({address:c.address,storage:[{slot:c.slot,value:c.value+1n}]}));
 const hypothetical=deriveExistingAccountStateRoot(parent.stateRoot,entries,changes);
 const reverse=deriveExistingAccountStateRoot(parent.stateRoot,entries,[...changes].reverse());
 if(hypothetical.stateRoot===parent.stateRoot||hypothetical.stateRoot!==reverse.stateRoot)throw Error('Inconsistent hypothetical state roots');
 console.log(JSON.stringify({domain:f.domain,blockHash:header.hash,parentStateRoot:parent.stateRoot,verifiedAccounts:entries.length,changedAccounts:chosen.length,noOpRootMatches:true,editOrderIndependent:true,hypotheticalStateRoot:hypothetical.stateRoot,consensusAuthenticated:false,executionReplayed:false,authorization:false}));
}
