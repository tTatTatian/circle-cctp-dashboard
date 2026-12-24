export function classifyMainnetMintAttempt(raw:string|null,nonce:string):'absent'|'rejected'|'blocked'{
 if(!/^0x[0-9a-f]{64}$/i.test(nonce))return 'blocked';
 if(raw===null)return 'absent';
 try{
  const v=JSON.parse(raw);
  if(!v||v.state!=='rejected'||typeof v.attempt!=='string'||!v.attempt||typeof v.nonce!=='string'||v.nonce.toLowerCase()!==nonce.toLowerCase()||!Number.isSafeInteger(v.rejectedAt)||v.rejectedAt<=0)return 'blocked';
  return 'rejected';
 }catch{return 'blocked';}
}
// Classification is local evidence only; never grants retry or spending authorization.
