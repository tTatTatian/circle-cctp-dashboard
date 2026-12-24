import {type Hex} from 'viem';
import {normalizeAccesses,parseWitnessProof,verifyReplayAccount,verifyPartialReplayBundle,type WitnessAccess,type WitnessEntry} from './replayWitnessBundle';
type Batch={selected:readonly WitnessAccess[];entries:readonly WitnessEntry[]};
type Parsed=ReturnType<typeof parseWitnessProof>;
const q=(n:bigint)=>'0x'+n.toString(16);
export function mergeReplayWitnessBatches(root:Hex,batches:readonly Batch[]){
 if(batches.length>32)throw Error('Too many witness batches');
 const selected=normalizeAccesses(batches.flatMap(b=>b.selected));
 const merged=new Map<Hex,{proof:Parsed;code:Hex}>();
 for(const b of batches){
  verifyPartialReplayBundle(root,b.selected,b.entries);
  for(const e of b.entries){
   const p=parseWitnessProof(e.proof),code=e.code.toLowerCase() as Hex;
   const prev=merged.get(p.address);
   if(!prev){merged.set(p.address,{proof:p,code});continue;}
   if(prev.code!==code||prev.proof.nonce!==p.nonce||prev.proof.balance!==p.balance||prev.proof.storageHash!==p.storageHash||prev.proof.codeHash!==p.codeHash)throw Error('Inconsistent authenticated account');
   const slots=new Map(prev.proof.storageProof.map(s=>[s.key,s]));
   for(const slot of p.storageProof){
    const old=slots.get(slot.key);if(old&&old.value!==slot.value)throw Error('Inconsistent authenticated storage');
    slots.set(slot.key,slot);
   }
   prev.proof={...prev.proof,storageProof:[...slots.values()].sort((a,b)=>a.key.localeCompare(b.key))};
  }
 }
 const entries:WitnessEntry[]=[...merged.values()].map(({proof,code})=>({code,proof:{...proof,nonce:q(proof.nonce),balance:q(proof.balance),storageProof:proof.storageProof.map(s=>({...s,value:q(s.value)}))}}));
 const coverage=selected.map(a=>{
  const e=merged.get(a.address),known=new Set(e?.proof.storageProof.map(s=>s.key)??[]);
  return {address:a.address,accountVerified:!!e,missingSlots:a.slots.filter(s=>!known.has(s))};
 });
 // Every merged account is reverified using exactly its acquired slots.
 for(const e of entries){
  const p=parseWitnessProof(e.proof);verifyReplayAccount(root,{address:p.address,slots:p.storageProof.map(s=>s.key)},e);
 }
 return {selected,entries,coverage,verifiedAccounts:entries.length,selectedComplete:selected.length>0&&coverage.every(a=>a.accountVerified&&a.missingSlots.length===0),accessCompletenessVerified:false as const,consensusAuthenticated:false as const,executionReplayed:false as const,authorization:false as const};
}
