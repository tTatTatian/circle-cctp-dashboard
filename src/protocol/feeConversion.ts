import type {NormalizedFee} from './feeComparison';
export type UsdRate={currency:string;usdPerUnit:string;observedAt:number;source:string};
const scale=10n**18n;
function parse(s:string){if(!/^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/.test(s))throw new Error('Invalid decimal');const [w,f='']=s.split('.');return BigInt(w)*scale+BigInt(f.padEnd(18,'0'));}
export function convertFeesToUsd(fees:readonly NormalizedFee[],rates:readonly UsdRate[],now:number,maxAgeMs=60000):NormalizedFee[]{
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<=0)throw new Error('Invalid quote clock');
 return fees.map(f=>{const amount=parse(f.amount);if(f.currency==='USD')return f;
 const matches=rates.filter(r=>r.currency===f.currency);if(matches.length!==1)throw new Error('Missing or ambiguous exchange rate');
 const r=matches[0];if(!r.source||!Number.isSafeInteger(r.observedAt)||r.observedAt>now||now-r.observedAt>maxAgeMs)throw new Error('Stale or invalid exchange rate');
 const rate=parse(r.usdPerUnit);if(rate<=0n)throw new Error('Invalid exchange rate');
 const units=(amount*rate+scale-1n)/scale;
 return {currency:'USD',amount:(units/scale).toString()+'.'+(units%scale).toString().padStart(18,'0')};});
}
// Caller must supply verified rates and complete fee inputs. No price feed is implied.
