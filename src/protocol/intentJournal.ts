import {fingerprintIntent,type TransferIntent} from './transferIntent';
import type {JournalStorage} from './journal';
export class IntentJournal {
 constructor(private storage:JournalStorage){}
 private key(id:string){if(!id||id.length>128)throw new Error('Invalid transfer identifier');return 'circle-cctp-intent-v1:'+id;}
 record(id:string,intent:TransferIntent){
 const key=this.key(id),fingerprint=fingerprintIntent(intent),existing=this.storage.getItem(key);
 if(existing!==null&&existing!==fingerprint)throw new Error('Conflicting transfer intent');
 this.storage.setItem(key,fingerprint);return fingerprint;
 }
 assertMatches(id:string,intent:TransferIntent){
 const expected=this.storage.getItem(this.key(id));
 if(!expected||expected!==fingerprintIntent(intent))throw new Error('Missing or mismatched transfer intent');
 return expected;
 }
}
// Local storage is mutable and is not wallet authentication. Use under exclusive lock.
