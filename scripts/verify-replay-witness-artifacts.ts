import {readFileSync,existsSync} from 'node:fs';
import {reconstructHeader,verifyRpcBlockTransactions} from '../src/protocol/blockCommitmentEvidence';
import {verifyPartialReplayBundle} from '../src/protocol/replayWitnessBundle';
const fixtures=[{domain:0,hash:'0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0'},{domain:6,hash:'0xdc0e9aeaa49902f940013cc31d2ca62302ad0ebdfc9c61fe413a7776c102707b'}] as const;
for(const f of fixtures){
 const path='replay-witness-evidence/'+f.domain+'.json';
 if(!existsSync(path)){console.log(JSON.stringify({domain:f.domain,artifactAvailable:false,authorization:false}));continue;}
 const raw=readFileSync(path,'utf8');if(raw.length>32000000)throw Error('Artifact size exceeded');
 const a=JSON.parse(raw),header=reconstructHeader(a.block),parent=reconstructHeader(a.parent);
 if(parent.hash!==header.parentHash||parent.height+1n!==header.height||a.report.domain!==f.domain||a.report.target!==f.hash||a.report.blockHash!==header.hash||a.report.parentHash!==parent.hash||a.report.parentStateRoot!==parent.stateRoot||!Number.isSafeInteger(a.report.targetIndex)||a.block.transactions[a.report.targetIndex]!==f.hash)throw Error('Artifact header or target identity mismatch');
 const transactionRootVerified=a.fullBlock!==null&&verifyRpcBlockTransactions(a.block,a.fullBlock,f.domain).transactionRootVerified;
 const verified=verifyPartialReplayBundle(parent.stateRoot,a.selected,a.entries);
 if(verified.verifiedAccounts!==a.report.verifiedAccounts||verified.selectedComplete!==a.report.verifiedSelected||transactionRootVerified!==a.report.transactionRootVerified)throw Error('Artifact verification disagrees with report');
 console.log(JSON.stringify({domain:f.domain,artifactAvailable:true,headerHashVerified:true,transactionRootVerified,...verified}));
}
