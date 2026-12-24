import {fromRlp,toRlp,toHex,type Hex} from 'viem';
import {verifySecureTrieProof} from './stateTrieProof';
type Witness={address:Hex;accountProof:readonly Hex[];storageHash:Hex;codeHash:Hex;nonce:number|bigint;balance:bigint;storageProof:readonly {key:Hex;value:bigint;proof:readonly Hex[]}[]};
function scalar(x:Hex){if(!/^0x(?:[0-9a-f]{2})*$/i.test(x)||x.startsWith('0x00'))throw Error('Noncanonical integer');return x==='0x'?0n:BigInt(x);}
export function verifyStateWitness(root:Hex,address:Hex,slots:readonly Hex[],witness:Witness){
 if(!/^0x[0-9a-f]{40}$/i.test(address)||address.toLowerCase()!==witness.address.toLowerCase())throw Error('Account mismatch');
 const raw=verifySecureTrieProof(root,address,witness.accountProof);
 if(raw===null)throw Error('Account absent');
 const account=fromRlp(raw,'hex');
 if(!Array.isArray(account)||account.length!==4||!account.every(x=>typeof x==='string')||toRlp(account as Hex[])!==raw)throw Error('Invalid account RLP');
 const [nonce,balance,storageRoot,codeHash]=account as Hex[];
 if(!/^0x[0-9a-f]{64}$/i.test(storageRoot)||!/^0x[0-9a-f]{64}$/i.test(codeHash)||storageRoot.toLowerCase()!==witness.storageHash.toLowerCase()||codeHash.toLowerCase()!==witness.codeHash.toLowerCase()||scalar(nonce)!==BigInt(witness.nonce)||scalar(balance)!==witness.balance)throw Error('Account witness mismatch');
 if(slots.length!==witness.storageProof.length||new Set(slots.map(s=>s.toLowerCase())).size!==slots.length)throw Error('Storage proof count mismatch');
 const values=slots.map(slot=>{
 if(!/^0x[0-9a-f]{64}$/i.test(slot))throw Error('Invalid storage slot');
 const matches=witness.storageProof.filter(p=>toHex(BigInt(p.key),{size:32}).toLowerCase()===slot.toLowerCase());
 if(matches.length!==1)throw Error('Storage proof missing or duplicate');
 const p=matches[0],raw=verifySecureTrieProof(storageRoot,slot,p.proof);
 const decoded=raw===null?'0x':fromRlp(raw,'hex');
 if(typeof decoded!=='string'||(raw!==null&&toRlp(decoded)!==raw))throw Error('Invalid storage RLP');
 const value=scalar(decoded);
 if((raw!==null&&value===0n)||value!==p.value)throw Error('Storage witness mismatch');
 return {slot,value};
 });
 return {storageRoot,codeHash,values,verifiedAgainstSuppliedRoot:true as const,consensusAuthenticated:false as const,executionAuthorized:false as const};
}
