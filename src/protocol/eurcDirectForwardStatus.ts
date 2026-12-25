import type {Hex} from 'viem';
export type EurcForwardStatus={attestation:'pending'|'complete';forwardState:'UNKNOWN'|'PENDING'|'SENT'|'CONFIRMED'|'COMPLETE'|'FAILED';destinationCandidate?:Hex;settlementVerified:false};
const pending=():EurcForwardStatus=>({attestation:'pending',forwardState:'UNKNOWN',settlementVerified:false});
export function parseEurcForwardStatus(raw:unknown,source:number):EurcForwardStatus{
 if(![0,6].includes(source)||!raw||typeof raw!=='object'||!Array.isArray((raw as {messages?:unknown}).messages))throw Error('Invalid Circle message status');
 const messages=(raw as {messages:unknown[]}).messages;
 if(messages.length===0)return pending();
 if(messages.length!==1||!messages[0]||typeof messages[0]!=='object')throw Error('Ambiguous Circle source message');
 const row=messages[0] as Record<string,unknown>;
 if(row.status!=='complete')return pending();
 if(typeof row.message!=='string'||!/^0x[0-9a-fA-F]{682}$/.test(row.message)||row.message.slice(298,322).toLowerCase()!=='8b99e90a0000000000000002'||Number.parseInt(row.message.slice(10,18),16)!==source||Number.parseInt(row.message.slice(18,26),16)!==(source===6?0:6)||typeof row.attestation!=='string'||!/^0x(?:[0-9a-fA-F]{130})+$/.test(row.attestation))throw Error('Unexpected CCTPx message status');
 const allowed=['PENDING','SENT','CONFIRMED','COMPLETE','FAILED'] as const;
 const forwardState=allowed.find(s=>s===row.forwardState)??'UNKNOWN';
 const candidate=forwardState==='COMPLETE'&&typeof row.forwardTxHash==='string'&&/^0x[0-9a-fA-F]{64}$/.test(row.forwardTxHash)?row.forwardTxHash.toLowerCase() as Hex:undefined;
 // The API is only a hint; the journal's authenticated settlement must independently verify it.
 return {attestation:'complete',forwardState,destinationCandidate:candidate,settlementVerified:false};
}
export async function getEurcDirectForwardStatus(source:number,sourceTx:Hex,signal?:AbortSignal){
 if(![0,6].includes(source)||!/^0x[0-9a-f]{64}$/i.test(sourceTx))throw Error('Invalid original source transaction');
 const url=new URL('https://iris-api.circle.com/v2/messages/'+source);
 url.searchParams.set('transactionHash',sourceTx);
 const response=await fetch(url,{cache:'no-store',redirect:'error',signal:signal??AbortSignal.timeout(15000)});
 if(response.status===404)return pending();
 if(response.status===429)throw Error('Circle rate limited; wait five minutes before checking again');
 if(!response.ok)throw Error('Circle status HTTP '+response.status);
 return parseEurcForwardStatus(await response.json(),source);
}
