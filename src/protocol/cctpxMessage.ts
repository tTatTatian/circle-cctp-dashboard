import {getAddress,type Hex} from 'viem';
// Circle TransferMessage.sol, verified service implementation; evidence run 50496153165.
// Recovery policy deliberately accepts only 20-byte EVM addresses and no hooks.
export function decodeCctpxMessageBody(body:Hex){
 const h=body.slice(2).toLowerCase();
 if(!/^0x(?:[0-9a-fA-F]{2})+$/.test(body)||h.length!==386||h.slice(0,24)!=='8b99e90a0000000000000002')throw Error('Unsupported CCTPx body');
 const field=(start:number,length:number)=>h.slice(start*2,(start+length)*2);
 const tokenId=('0x'+field(12,32)) as Hex;
 const amount=BigInt('0x'+field(44,32));
 const expirationBlock=BigInt('0x'+field(76,32));
 const feeExecuted=BigInt('0x'+field(108,32));
 if(field(140,1)!=='00'||field(141,4)!=='00000014'||field(145,4)!=='00000014'||field(149,4)!=='00000000')throw Error('Unsupported address or hook layout');
 return {tokenId,amount,expirationBlock,feeExecuted,sourceAddress:getAddress('0x'+field(153,20)),destinationAddress:getAddress('0x'+field(173,20)),authorization:false as const};
}
