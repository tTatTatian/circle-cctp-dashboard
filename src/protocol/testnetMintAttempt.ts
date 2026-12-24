import {TransferJournal,type JournalStorage} from './journal';
const key=(id:string)=>'circle-testnet-mint-attempt:'+id;
export function hasTestnetMintAttempt(storage:JournalStorage,id:string){
 const raw=storage.getItem(key(id));
 if(raw===null)return false;
 try{const value=JSON.parse(raw);if(!/^0x[0-9a-f]{64}$/i.test(value?.nonce)||typeof value.attempt!=='string'||!value.attempt)return true;if(value.state==='rejected')return false;if(value.state!=='reserved')return true;const record=new TransferJournal(storage).list().find(r=>r.id===id);return !(record?.state==='recovery-required'&&!record.destinationTx&&record.revertedMints?.some(e=>e.attempt===value.attempt&&e.nonce.toLowerCase()===value.nonce.toLowerCase()));}
 catch{return true;}
}
// A crash, timeout, lost response or unknown failure is not evidence of no send.
export function assertNoTestnetMintAttempt(storage:JournalStorage,id:string){
 if(hasTestnetMintAttempt(storage,id))throw new Error('A destination mint may already have been submitted; inspect the nonce and receipt before another attempt');
}
export function reserveTestnetMintAttempt(storage:JournalStorage,id:string,nonce:string){
 assertNoTestnetMintAttempt(storage,id);
 if(!/^0x[0-9a-fA-F]{64}$/.test(nonce))throw new Error('Invalid mint nonce');
 const attempt=globalThis.crypto.randomUUID();
 const reservation=JSON.stringify({state:'reserved',attempt,nonce:nonce.toLowerCase(),startedAt:Date.now()});
 storage.setItem(key(id),reservation);
 // Only the exact active raw wallet request may report explicit user rejection.
 return ()=>{if(storage.getItem(key(id))!==reservation)throw Error('Mint reservation changed');storage.setItem(key(id),JSON.stringify({state:'rejected',attempt,nonce:nonce.toLowerCase()}));};
}
