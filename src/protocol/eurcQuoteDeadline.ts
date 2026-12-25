import {independentRead} from './conventionalRpc';
// Verified IFeeManager.Quote packed expiry layout, evidence run 51792705563.
type Head={number:bigint;timestamp:bigint};
const mask=(1n<<248n)-1n;
export function assertEurcQuoteDeadline(raw:bigint,heads:readonly Head[],now=Date.now()){
 if(raw<0n||raw>=(1n<<256n)||heads.length!==2||heads.some(h=>h.number<=0n||h.timestamp<=0n)||!Number.isSafeInteger(now)||now<=0)throw Error('Invalid quote expiry observations');
 const mode=raw>>248n,deadline=raw&mask;
 if(mode>1n)throw Error('Unsupported quote expiry mode');
 const max=(a:bigint,b:bigint)=>a>b?a:b;
 const wall=BigInt(Math.floor(now/1000));
 // Do not accept stale timestamp heads; a lagging RPC cannot extend a quote.
 if(heads.some(h=>h.timestamp+120n<wall||h.timestamp>wall+30n))throw Error('Stale or inconsistent quote expiry heads');
 const latest=mode===0n?max(wall,max(heads[0].timestamp,heads[1].timestamp)):max(heads[0].number,heads[1].number);
 const margin=mode===0n?5n:1n;
 if(deadline<=latest+margin)throw Error('EURC quote expired or too close to expiry; request fresh quote');
 return {mode:mode===0n?'timestamp':'block',deadline,latest,margin,expiryVerified:true as const};
}
export async function verifyEurcQuoteDeadline(source:number,raw:bigint){
 const heads=await independentRead(source,'EURC quote expiry',async c=>{
  const b=await c.getBlock({blockTag:'latest'});
  if(b.number===null||!b.hash)throw Error('Missing canonical quote expiry head');
  return {number:b.number,timestamp:b.timestamp};
 });
 return assertEurcQuoteDeadline(raw,heads);
}
