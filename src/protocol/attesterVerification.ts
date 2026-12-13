import {getAddress,keccak256,recoverAddress,type Hex,type Address} from 'viem';
// Caller must independently obtain the enabled attesters and threshold from the trusted transmitter.
export async function verifyAttesterSignatures(message:Hex,attestation:Hex,enabled:readonly Address[],threshold:number){
 if(!/^0x(?:[0-9a-fA-F]{2})+$/.test(message)||!/^0x(?:[0-9a-fA-F]{130})+$/.test(attestation))throw new Error('Malformed message or signatures');
 const allowed=new Set(enabled.map(a=>getAddress(a).toLowerCase()));
 if(!Number.isSafeInteger(threshold)||threshold<1||threshold>allowed.size||(attestation.length-2)/130!==threshold)throw new Error('Invalid signature threshold');
 const hash=keccak256(message);let previous=0n;const signers:Address[]=[];
 for(let i=2;i<attestation.length;i+=130){
  const signature=('0x'+attestation.slice(i,i+130)) as Hex;
  if(!['1b','1c'].includes(signature.slice(-2).toLowerCase()))throw new Error('Invalid recovery identifier');
  const signer=await recoverAddress({hash,signature});const numeric=BigInt(signer);
  if(numeric<=previous||!allowed.has(signer.toLowerCase()))throw new Error('Unauthorized, duplicate or unordered signer');
  previous=numeric;signers.push(signer);
 }
 return signers;
}
// Does not authorize minting; trusted on-chain configuration and message binding are mandatory.
