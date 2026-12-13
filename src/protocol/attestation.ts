const endpoint='https://iris-api-sandbox.circle.com/v2/messages';
export async function lookupTestnetAttestation(domain:number,transactionHash:string,signal?:AbortSignal):Promise<unknown>{
 if(![0,6].includes(domain)||!/^0x[0-9a-fA-F]{64}$/.test(transactionHash))throw new Error('Unsupported testnet recovery input');
 const url=new URL(endpoint+'/'+domain);url.searchParams.set('transactionHash',transactionHash);
 const response=await fetch(url,{signal,headers:{Accept:'application/json'},cache:'no-store'});
 if(!response.ok)throw new Error('Attestation lookup HTTP '+response.status);
 const result:unknown=await response.json();
 if(!result||typeof result!=='object'||!('messages' in result)||!Array.isArray(result.messages))throw new Error('Unexpected attestation response');
 return result;
}
// Untrusted API response: verify message, recipient, amount and destination before any mint.
