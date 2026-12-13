import {getAddress,keccak256,encodeAbiParameters,parseAbiParameters,type Address} from 'viem';
export type TransferIntent={sourceDomain:number;destinationDomain:number;sender:Address;recipient:Address;burnToken:Address;destinationToken:Address;amount:bigint};
export function fingerprintIntent(intent:TransferIntent){
 if(![intent.sourceDomain,intent.destinationDomain].every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff)||intent.sourceDomain===intent.destinationDomain||intent.amount<=0n)throw new Error('Invalid transfer intent');
 const addresses=[intent.sender,intent.recipient,intent.burnToken,intent.destinationToken].map(a=>getAddress(a));
 if(addresses.some(a=>BigInt(a)===0n))throw new Error('Zero address');
 return keccak256(encodeAbiParameters(parseAbiParameters('uint32,uint32,address,address,address,address,uint256'),[intent.sourceDomain,intent.destinationDomain,addresses[0],addresses[1],addresses[2],addresses[3],intent.amount]));
}
// Fingerprint is not a wallet signature or authenticated persistence.
