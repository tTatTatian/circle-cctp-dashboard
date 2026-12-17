import {getAddress,type Hex} from 'viem';
// Candidate layout derived from observed Circle type-2 messages, not an audited ABI.
export function decodeCctpxMessageBody(body:Hex){
 const h=body.slice(2).toLowerCase();
 if(!/^0x(?:[0-9a-fA-F]{2})+$/.test(body)||![380,386].includes(h.length)||h.slice(0,24)!=='8b99e90a0000000000000002')throw Error('Unsupported CCTPx body');
 const tokenId=('0x'+h.slice(24,88)) as Hex;
 const amount=BigInt('0x'+h.slice(88,152));
 const expirationBlock=BigInt('0x'+h.slice(152,216));
 const feeExecuted=BigInt('0x'+h.slice(216,280));
 if(!/^0*$/.test(h.slice(280,-100)))throw Error('Unsupported extension');
 if(h.slice(-100,-80)!=='00140000001400000000')throw Error('Unsupported address or hook layout');
 return {tokenId,amount,expirationBlock,feeExecuted,sourceAddress:getAddress('0x'+h.slice(-80,-40)),destinationAddress:getAddress('0x'+h.slice(-40)),authorization:false as const};
}
