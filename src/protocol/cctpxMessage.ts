import {getAddress,type Hex} from 'viem';
// Observed packed type-2, version-0 CCTPx body; unsupported variants fail closed.
export function decodeCctpxMessageBody(body:Hex){
 const h=body.slice(2).toLowerCase();
 if(!/^0x(?:[0-9a-fA-F]{2})+$/.test(body)||h.length!==306||h.slice(0,24)!=='8b99e90a0000000000000002')throw Error('Unsupported CCTPx body');
 const tokenId=('0x'+h.slice(24,88)) as Hex;
 const amount=BigInt('0x'+h.slice(88,152));
 const expirationBlock=BigInt('0x'+h.slice(152,216));
 const feeExecuted=BigInt('0x'+h.slice(216,280));
 // Layout must be verified against contract source before authorizing settlement.
 return {tokenId,amount,expirationBlock,feeExecuted,authorization:false as const};
}
