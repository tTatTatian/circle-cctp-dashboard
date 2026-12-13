export async function withRecoveryLock<T>(operation:()=>Promise<T>):Promise<T>{
 if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Exclusive browser locking unavailable; recovery blocked');
 return navigator.locks.request('circle-cctp-transfer-v1',{mode:'exclusive',ifAvailable:true},async lock=>{
  if(!lock)throw new Error('Another tab is handling a transfer');
  return operation();
 });
}
// All future submission and recovery entry points must share this lock.
