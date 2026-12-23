import {Base,Ethereum} from '@circle-fin/bridge-kit';
const canonical=(value:unknown):string=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):typeof v==='bigint'?v.toString():v);
const chain=(domain:number)=>domain===0?Ethereum:domain===6?Base:null;
// Persisted SDK results are untrusted. Do not let chain overrides, RPC URLs,
// contracts, custom fees or arbitrary configuration reach retry().
export function requireCanonicalRetryConfiguration(result:{source:{chain:unknown};destination:{chain:unknown};config?:unknown},source:number,destination:number,speed:'FAST'|'SLOW'){
 const from=chain(source),to=chain(destination);
 if(!from||!to||source===destination||!['FAST','SLOW'].includes(speed))throw Error('Unsupported retry network');
 if(canonical(result.source.chain)!==canonical(from)||canonical(result.destination.chain)!==canonical(to))throw Error('Persisted SDK network configuration does not match installed release');
 if(canonical(result.config)!==canonical({transferSpeed:speed}))throw Error('Unsupported persisted SDK retry configuration');
 return {sourceChain:from,destinationChain:to};
}
type Step={name:string;state:string;data?:unknown;txHash?:string;transactionHash?:string;batchId?:string};
export function requireBoundRetrySteps(steps:readonly Step[],attested:{message:string;attestation:string}){
 const order=['approve','approveFee','transfer','fetchAttestation','forward'];
 let last=-1;
 for(const step of steps){
  const index=order.indexOf(step.name);
  if(index<0||index<=last)throw Error('Unexpected or duplicated SDK retry step');
  last=index;
  if(index<2&&step.state!=='success')throw Error('Prior approval is not completed');
  if(step.name==='fetchAttestation'){
   if(step.state==='success'){
    const data=step.data as {message?:unknown;attestation?:unknown}|undefined;
    if(typeof data?.message!=='string'||typeof data.attestation!=='string'||data.message.toLowerCase()!==attested.message.toLowerCase()||data.attestation.toLowerCase()!==attested.attestation.toLowerCase())throw Error('Persisted attestation does not match verified Circle evidence');
    if(Object.keys(data).some(k=>!['message','attestation'].includes(k)))throw Error('Unverified persisted attestation fields');
   }else if(step.data!=null)throw Error('Unverified partial attestation data');
  }
  if(step.name==='forward'&&(step.state==='success'||step.txHash||step.transactionHash||step.batchId||step.data!=null))throw Error('Existing or ambiguous destination evidence');
 }
}
