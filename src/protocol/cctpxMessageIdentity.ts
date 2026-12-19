import {type Hex} from 'viem';

// CCTP v2 attestation may populate nonce, executed finality and fee fields.
// Compare immutable header and burn intent fields, not the entire message hash.
export function inspectCctpxMessageIdentity(source:Hex,destination:Hex){
 const valid=(m:Hex)=>/^0x(?:[0-9a-fA-F]{2})+$/.test(m)&&m.length>=754;
 if(!valid(source)||!valid(destination))throw new Error('Invalid CCTP v2 message');
 const a=source.toLowerCase(),b=destination.toLowerCase();
 if(a.slice(2,10)!=='00000001'||b.slice(2,10)!=='00000001')throw new Error('Unsupported message version');
 const same=(start:number,end:number)=>a.slice(2+start*2,2+end*2)===b.slice(2+start*2,2+end*2);
 if(a.slice(298,306)!=='00000001'||b.slice(298,306)!=='00000001')throw new Error('Unsupported burn message version');
 if(!same(0,12)||!same(44,144)||!same(148,344)||a.slice(754)!==b.slice(754))throw new Error('Immutable CCTP message fields mismatch');
 const maxFee=BigInt('0x'+b.slice(562,626));
 const fee=BigInt('0x'+b.slice(626,690));
 if(fee>maxFee)throw new Error('Executed fee exceeds maximum');
 // This comparison is only a candidate binding. Attestation, nonce, trusted
 // transmitter, fee policy and destination delivery must be verified separately.
 return {immutableFieldsMatched:true as const,settlementVerified:false as const,retryAuthorized:false as const};
}

export function extractCandidateAttestedNonce(source:Hex,attested:Hex){
 inspectCctpxMessageIdentity(source,attested);
 const nonce=('0x'+attested.slice(26,90)) as Hex;
 if(!/^0x[0-9a-fA-F]{64}$/.test(nonce)||BigInt(nonce)===0n)throw new Error('Missing attested nonce');
 const sourceNonce=('0x'+source.slice(26,90)) as Hex;
 if(BigInt(sourceNonce)!==0n&&sourceNonce.toLowerCase()!==nonce.toLowerCase())throw new Error('Source nonce mismatch');
 return {nonce,destinationDomain:Number.parseInt(attested.slice(18,26),16),attestationVerified:false as const,retryAuthorized:false as const};
}
