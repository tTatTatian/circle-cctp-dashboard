import type {JournalStorage} from './journal';
// Persist before wallet submission. A crash, timeout, or lost RPC response is not proof
// that no transaction was sent. Only read-only inspection may resolve ambiguity.
export function assertNoTestnetMintAttempt(storage:JournalStorage,id:string){
 if(storage.getItem('circle-testnet-mint-attempt:'+id)!==null)throw new Error('A destination mint may already have been submitted; inspect the nonce and receipt before another attempt');
}
export function reserveTestnetMintAttempt(storage:JournalStorage,id:string,nonce:string){
 assertNoTestnetMintAttempt(storage,id);
 if(!/^0x[0-9a-fA-F]{64}$/.test(nonce))throw new Error('Invalid mint nonce');
 storage.setItem('circle-testnet-mint-attempt:'+id,JSON.stringify({nonce:nonce.toLowerCase(),startedAt:Date.now()}));
}
