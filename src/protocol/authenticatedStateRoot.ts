import {toRlp,type Hex} from 'viem';
import {createAuthenticatedTrieEditor} from './authenticatedTrieEditor';
import {parseWitnessProof,verifyReplayAccount,type WitnessEntry} from './replayWitnessBundle';
type Change={address:Hex;nonce?:bigint;balance?:bigint;storage?:readonly {slot:Hex;value:bigint}[]};
const scalar=(n:bigint):Hex=>{
 if(n<0n||n>=1n<<256n)throw Error('State integer out of bounds');
 return n===0n?'0x':('0x'+n.toString(16).padStart(Math.ceil(n.toString(16).length/2)*2,'0')) as Hex;
};
export function deriveExistingAccountStateRoot(root:Hex,entries:readonly WitnessEntry[],changes:readonly Change[]){
 if(changes.length>256)throw Error('State edit scope exceeded');
 const byAddress=new Map(entries.map(e=>[parseWitnessProof(e.proof).address,e]));
 if(byAddress.size!==entries.length)throw Error('Duplicate account evidence');
 const touched=new Set<Hex>();
 const plans=changes.map(c=>{
  const address=c.address.toLowerCase() as Hex,e=byAddress.get(address);
  if(!e||touched.has(address))throw Error('Missing or duplicate changed account');
  touched.add(address);
  const p=parseWitnessProof(e.proof),a=verifyReplayAccount(root,{address,slots:p.storageProof.map(s=>s.key)},e);
  if(!a.present)throw Error('Account creation unsupported');
  const nonce=c.nonce??a.nonce,balance=c.balance??a.balance;
  if(nonce<0n||nonce>=1n<<64n)throw Error('Account nonce out of bounds');
  if(nonce===0n&&balance===0n&&a.code==='0x')throw Error('Potential empty-account deletion unsupported');
  const slots=new Set<Hex>();
  const updates=(c.storage??[]).map(s=>{
   const key=s.slot.toLowerCase() as Hex,old=p.storageProof.find(x=>x.key===key);
   if(!old||old.value===0n||s.value===0n||slots.has(key))throw Error('Storage insertion, deletion or unknown slot unsupported');
   slots.add(key);return {old,value:toRlp(scalar(s.value))};
  });
  const editor=createAuthenticatedTrieEditor(p.storageHash,updates.map(s=>({key:s.old.key,proof:s.old.proof})));
  for(const s of updates)editor.replace(s.old.key,s.value);
  return {address,proof:p.accountProof,value:toRlp([scalar(nonce),scalar(balance),editor.root,p.codeHash])};
 });
 const accounts=createAuthenticatedTrieEditor(root,plans.map(p=>({key:p.address,proof:p.proof})));
 for(const p of plans)accounts.replace(p.address,p.value);
 return {stateRoot:accounts.root,changedAccounts:plans.length,consensusAuthenticated:false as const,executionReplayed:false as const,authorization:false as const};
}
