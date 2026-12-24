import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {type Hex} from 'viem';
import {reconstructHeader,verifyRpcBlockTransactions} from '../src/protocol/blockCommitmentEvidence';
import {normalizeAccesses,parseWitnessProof,verifyReplayAccount,type WitnessEntry} from '../src/protocol/replayWitnessBundle';
import {mergeReplayWitnessBatches} from '../src/protocol/replayWitnessAccumulator';
import {scopedArchiveWitnessRpc} from './scopedArchiveWitnessRpc';

const target='0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0';
const blockHash='0x33bda3ebc929c95683a80de01fb5ccab841ad425624bdc925b42ec0d2a60da57';
const parentHash='0x37d122339efb35a9889090d524f14e0066b3902692fa60edbbe03a547bee28f0';
const output='private-ethereum-witness-evidence';
async function main(){
 if(!process.env.CCTP_ETH_ARCHIVE_RPC)throw Error('CCTP_ETH_ARCHIVE_RPC repository secret not configured');
 const raw=readFileSync('prior-accumulated/replay-witness-accumulated/0.json','utf8');
 if(raw.length>32000000)throw Error('Artifact exceeds bound');
 const a=JSON.parse(raw),header=reconstructHeader(a.block),parent=reconstructHeader(a.parent);
 if(header.hash!==blockHash||parent.hash!==parentHash||header.parentHash!==parent.hash||parent.height+1n!==header.height||a.report.target!==target||a.report.domain!==0||!Number.isSafeInteger(a.report.targetIndex)||a.block.transactions[a.report.targetIndex]!==target)throw Error('Incorrect pinned Ethereum fixture');
 if(!a.fullBlock||!verifyRpcBlockTransactions(a.block,a.fullBlock,0).transactionRootVerified)throw Error('Unverified transaction trie');
 const selected=normalizeAccesses(a.selected);
 const acquired=(a.entries as WitnessEntry[]).map(e=>{const p=parseWitnessProof(e.proof);return {address:p.address,slots:p.storageProof.map(s=>s.key)};});
 const known=mergeReplayWitnessBatches(parent.stateRoot,[{selected,entries:[]},{selected:acquired,entries:a.entries}]);
 const missing=known.coverage.filter(x=>!x.accountVerified||x.missingSlots.length).map(x=>({address:x.address,slots:x.missingSlots}));
 const select={blockHash:parent.hash,requireCanonical:true},number='0x'+parent.height.toString(16);
 const rpc=scopedArchiveWitnessRpc(process.env.CCTP_ETH_ARCHIVE_RPC,{hash:parent.hash,height:parent.height},missing);
 if(BigInt(await rpc.request('eth_chainId',[]) as string)!==1n)throw Error('Wrong archive chain');
 const newEntries:WitnessEntry[]=[],acquiredNew:typeof missing=[],failures:string[]=[];
 for(const access of missing){
  try{
   let proof:unknown;
   try{proof=await rpc.request('eth_getProof',[access.address,access.slots,select]);}
   catch{proof=await rpc.request('eth_getProof',[access.address,access.slots,number]);}
   let code:Hex;
   // Reuse verified code for partially acquired accounts. For absent or
   // code-less accounts the empty code is independently proven by codeHash.
   const prior=known.entries.find(e=>parseWitnessProof(e.proof).address===access.address);
   if(prior)code=prior.code;
   else {
    try{const e={proof,code:'0x' as Hex};verifyReplayAccount(parent.stateRoot,access,e);code='0x';}
    catch{try{code=await rpc.request('eth_getCode',[access.address,select]) as Hex;}catch{code=await rpc.request('eth_getCode',[access.address,number]) as Hex;}}
   }
   const entry={proof,code};verifyReplayAccount(parent.stateRoot,access,entry);newEntries.push(entry);acquiredNew.push(access);
  }catch{failures.push(access.address);}
 }
 const result=mergeReplayWitnessBatches(parent.stateRoot,[{selected,entries:[]},{selected:acquired,entries:a.entries},{selected:acquiredNew,entries:newEntries}]);
 const report={domain:0,target,blockHash,parentHash,parentStateRoot:parent.stateRoot,targetIndex:a.report.targetIndex,transactionRootVerified:true,previousVerifiedAccounts:known.verifiedAccounts,selectedAccounts:result.selected.length,verifiedAccounts:result.verifiedAccounts,selectedSlots:result.selected.reduce((n,a)=>n+a.slots.length,0),verifiedSlots:result.entries.reduce((n,e)=>n+parseWitnessProof(e.proof).storageProof.length,0),selectedComplete:result.selectedComplete,requests:rpc.requests,failedAccounts:failures,accessCompletenessVerified:false,consensusAuthenticated:false,executionReplayed:false,authorization:false};
 mkdirSync(output,{recursive:true});writeFileSync(output+'/0.json',JSON.stringify({report,block:a.block,parent:a.parent,fullBlock:a.fullBlock,selected:result.selected,entries:result.entries},null,2));console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(e instanceof Error&&e.message==='CCTP_ETH_ARCHIVE_RPC repository secret not configured'?e.message:'Private witness run failed without exposing credentials');process.exitCode=1;});
