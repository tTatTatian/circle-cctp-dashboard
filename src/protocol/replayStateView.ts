import {type Hex} from 'viem';
import {parseWitnessProof,verifyReplayAccount,type WitnessEntry} from './replayWitnessBundle';
type Account={present:boolean;nonce:bigint;balance:bigint;code:Hex;storage:Map<Hex,bigint>};
const address=(a:Hex)=>{if(!/^0x[0-9a-f]{40}$/i.test(a))throw Error('Invalid replay account address');return a.toLowerCase() as Hex;};
const slot=(s:Hex)=>{if(!/^0x[0-9a-f]{64}$/i.test(s))throw Error('Invalid replay slot');return s.toLowerCase() as Hex;};
const uint=(v:bigint)=>{if(v<0n||v>=1n<<256n)throw Error('Replay value out of range');return v;};
const clone=(m:Map<Hex,Account>)=>new Map([...m].map(([k,a])=>[k,{...a,storage:new Map(a.storage)}]));
// Offline witness-backed state input and transactional overlay. This is not an EVM,
// trie mutation implementation, or evidence that execution has been replayed.
export function createReplayStateView(root:Hex,entries:readonly WitnessEntry[]){
 const original=new Map<Hex,Account>();
 for(const e of entries){
  const p=parseWitnessProof(e.proof);
  if(original.has(p.address))throw Error('Duplicate replay account');
  const v=verifyReplayAccount(root,{address:p.address,slots:p.storageProof.map(s=>s.key)},e);
  original.set(p.address,{present:v.present,nonce:v.nonce,balance:v.balance,code:v.code as Hex,storage:new Map(v.values.map(x=>[x.slot,x.value]))});
 }
 let state=clone(original);const checkpoints:Map<Hex,Account>[]=[];
 function account(m:Map<Hex,Account>,a:Hex){const key=address(a),v=m.get(key);if(!v)throw Error('Missing authenticated account: '+key);return v;}
 function storage(m:Map<Hex,Account>,a:Hex,k:Hex){const v=account(m,a),key=slot(k);if(!v.present)return 0n;const value=v.storage.get(key);if(value===undefined)throw Error('Missing authenticated storage: '+address(a)+'/'+key);return value;}
 return {
  getAccount(a:Hex){const v=account(state,a);return {present:v.present,nonce:v.nonce,balance:v.balance};},
  getCode(a:Hex){return account(state,a).code;},
  getStorage(a:Hex,k:Hex){return storage(state,a,k);},
  getOriginalStorage(a:Hex,k:Hex){return storage(original,a,k);},
  putStorage(a:Hex,k:Hex,value:bigint){const v=account(state,a);if(!v.present)throw Error('Creation semantics not implemented');storage(state,a,k);v.storage.set(slot(k),uint(value));},
  putBalanceNonce(a:Hex,balance:bigint,nonce:bigint){const v=account(state,a);if(!v.present)throw Error('Creation semantics not implemented');uint(balance);if(nonce<0n||nonce>=1n<<64n)throw Error('Invalid account nonce');v.balance=balance;v.nonce=nonce;},
  checkpoint(){if(checkpoints.length>=64)throw Error('Replay checkpoint limit');checkpoints.push(clone(state));},
  commit(){if(!checkpoints.length)throw Error('No replay checkpoint');checkpoints.pop();},
  revert(){const prior=checkpoints.pop();if(!prior)throw Error('No replay checkpoint');state=prior;},
  authorization:false as const,executionReplayed:false as const
 };
}
