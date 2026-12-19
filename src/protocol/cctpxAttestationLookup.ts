import type {Hex} from 'viem';
// API response is untrusted until canonical source and destination verification.
export async function lookupCctpxAttestation(domain:number,sourceTx:Hex){
 if(![0,6].includes(domain)||!/^0x[0-9a-fA-F]{64}$/.test(sourceTx))throw Error('Unsupported authenticated recovery route');
 const url=new URL('https://iris-api.circle.com/v2/messages/'+domain);
 url.searchParams.set('transactionHash',sourceTx);
 const response=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('Attestation lookup HTTP '+response.status);
 const data=await response.json();
 if(!Array.isArray(data?.messages))throw Error('Invalid attestation response');
 if(data.messages.length===0)return null;
 if(data.messages.length!==1)throw Error('Ambiguous source messages');
 const entry=data.messages[0];
 if(entry?.status!=='complete')return null;
 if(typeof entry.message!=='string'||!/^0x[0-9a-fA-F]{682}$/.test(entry.message)||typeof entry.attestation!=='string'||!/^0x(?:[0-9a-fA-F]{130})+$/.test(entry.attestation))throw Error('Invalid CCTPx attestation encoding');
 if(entry.message.slice(298,322).toLowerCase()!=='8b99e90a0000000000000002'||Number.parseInt(entry.message.slice(10,18),16)!==domain)throw Error('Unexpected CCTPx source message');
 return {message:entry.message as Hex,attestation:entry.attestation as Hex,authorization:false as const};
}
