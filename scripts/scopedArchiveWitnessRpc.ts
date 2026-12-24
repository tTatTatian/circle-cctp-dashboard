import {archiveEndpoint,readOnlyArchiveRequest} from './archiveRpcPolicy';
type Access={address:string;slots:readonly string[]};
type Anchor={hash:string;height:bigint};
const addr=/^0x[0-9a-f]{40}$/i,word=/^0x[0-9a-f]{64}$/i;
export function scopedArchiveWitnessRpc(secret:string|undefined,anchor:Anchor,access:readonly Access[],fetcher:typeof fetch=fetch){
 if(!word.test(anchor.hash)||anchor.height<0n||access.length>20)throw Error('Invalid archive witness scope');
 const allowed=new Map<string,Set<string>>();
 for(const a of access){
  if(!addr.test(a.address)||a.slots.length>32||a.slots.some(s=>!word.test(s))||allowed.has(a.address.toLowerCase()))throw Error('Invalid archive witness access');
  allowed.set(a.address.toLowerCase(),new Set(a.slots.map(s=>s.toLowerCase())));
 }
 const url=archiveEndpoint(secret,'ethereum');
 const read=readOnlyArchiveRequest(url,45,fetcher);
 const selector=(value:unknown)=>{
  if(value==='0x'+anchor.height.toString(16))return true;
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const s=value as Record<string,unknown>;
  return Object.keys(s).length===2&&s.blockHash===anchor.hash&&s.requireCanonical===true;
 };
 let requests=0;
 return {get requests(){return requests;},async request(method:string,params:unknown[]){
  const address=typeof params[0]==='string'?params[0].toLowerCase():'';
  const slots=allowed.get(address);
  let ok=method==='eth_chainId'&&params.length===0;
  if(method==='eth_getCode')ok=!!slots&&params.length===2&&selector(params[1]);
  if(method==='eth_getProof')ok=!!slots&&params.length===3&&Array.isArray(params[1])&&params[1].length<=32&&new Set(params[1]).size===params[1].length&&params[1].every(s=>typeof s==='string'&&word.test(s)&&slots.has(s.toLowerCase()))&&selector(params[2]);
  if(!ok)throw Error('Archive witness request outside approved scope');
  if(requests>=45)throw Error('Archive witness request budget exhausted');
  requests++;
  return read({method,params});
 }};
}
