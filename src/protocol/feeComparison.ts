export type NormalizedFee={currency:string;amount:string};
export type ComparableQuote={mode:'standard'|'fast';complete:boolean;fees:readonly NormalizedFee[]};
function units(value:string){if(!/^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/.test(value))throw new Error('Invalid fee amount');const [w,f='']=value.split('.');return BigInt(w)*10n**18n+BigInt(f.padEnd(18,'0'));}
export function compareFees(a:ComparableQuote,b:ComparableQuote,currency:string){
 if(a.mode===b.mode||!currency||!a.complete||!b.complete||!a.fees.length||!b.fees.length)return {status:'unavailable' as const};
 if([...a.fees,...b.fees].some(f=>f.currency!==currency))return {status:'unavailable' as const};
 const total=(q:ComparableQuote)=>q.fees.reduce((sum,f)=>sum+units(f.amount),0n);
 const x=total(a),y=total(b);
 return {status:'comparable' as const,currency,scale:18,standardUnits:(a.mode==='standard'?x:y).toString(),fastUnits:(a.mode==='fast'?x:y).toString(),cheapest:x===y?'tie':x<y?a.mode:b.mode};
}
// Only compare independently normalized, complete quotes for identical transfer intents.
// No exchange-rate assumptions or automatic execution.
