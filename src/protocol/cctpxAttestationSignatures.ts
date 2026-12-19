import {getAddress,keccak256,recoverAddress,type Hex,type Address} from 'viem';

export async function recoverCctpxAttestationSigners(message:Hex,attestation:Hex){
 if(!/^0x(?:[0-9a-fA-F]{2})+$/.test(message)||!/^0x(?:[0-9a-fA-F]{130})+$/.test(attestation))throw new Error('Invalid attestation encoding');
 const digest=keccak256(message);
 const signers:Address[]=[];
 for(let i=2;i<attestation.length;i+=130){
 const signature=('0x'+attestation.slice(i,i+130)) as Hex;
 const v=Number.parseInt(signature.slice(-2),16);
 if(v!==27&&v!==28)throw new Error('Invalid recovery identifier');
 const signer=getAddress(await recoverAddress({hash:digest,signature}));
 if(signers.length&&BigInt(signer)<=BigInt(signers[signers.length-1]))throw new Error('Duplicate or unordered attester');
 signers.push(signer);
 }
 return {digest,signers,attestationVerified:false as const,retryAuthorized:false as const};
}
// Recovered signers are not trusted until checked against the authenticated
// destination transmitter's attester membership and threshold at a pinned block.
