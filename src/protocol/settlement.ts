import {getAddress} from 'viem';
export type ExpectedBurn={sourceDomain:number;destinationDomain:number;recipient:string;amount:bigint;burnToken:string};
export function validateV2Message(message:string,expected:ExpectedBurn){
 if(!/^0x(?:[0-9a-fA-F]{2})+$/.test(message))throw new Error('Invalid message encoding');
 const hex=message.slice(2);
 if(hex.length<752)throw new Error('Truncated V2 burn message');
 const read=(offset:number,length:number)=>BigInt('0x'+hex.slice(offset*2,(offset+length)*2));
 const address=(offset:number)=>{if(read(offset,12)!==0n)throw new Error('Non-EVM address');return getAddress('0x'+hex.slice((offset+12)*2,(offset+32)*2));};
 if(read(0,4)!==1n||read(148,4)!==1n)throw new Error('Unsupported message version');
 if(read(4,4)!==BigInt(expected.sourceDomain)||read(8,4)!==BigInt(expected.destinationDomain))throw new Error('Domain mismatch');
 if(address(152)!==getAddress(expected.burnToken)||address(184)!==getAddress(expected.recipient)||read(216,32)!==expected.amount)throw new Error('Burn details mismatch');
 return {nonce:'0x'+hex.slice(24,88),feeExecuted:read(312,32)};
}
// Structural validation only. Does not verify attester signatures, trusted messenger,
// source receipt, destination mint or finality. Never authorizes execution.
