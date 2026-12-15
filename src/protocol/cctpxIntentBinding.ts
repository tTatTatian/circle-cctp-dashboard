import {getAddress,parseUnits} from 'viem';
export type EurcIntent={wallet:string;recipient:string;amount:string;source:number;destination:number};
export type DecodedTransfer={sender:string;recipient:string;amount:bigint;source:number;destination:number;tokenId:string};
export function matchEurcIntent(intent:EurcIntent,transfer:DecodedTransfer,registry:{tokenId:string;decimals:number}){
 if(!/^0x[0-9a-fA-F]{64}$/.test(registry.tokenId)||!Number.isInteger(registry.decimals)||registry.decimals<0||registry.decimals>36)throw new Error('Invalid registry evidence');
 if(!/^\d+(\.\d+)?$/.test(intent.amount)||((intent.amount.split('.')[1]??'').length>registry.decimals))throw new Error('Invalid amount precision');
 const amount=parseUnits(intent.amount,registry.decimals);
 return amount>0n&&transfer.amount===amount&&intent.source!==intent.destination&&transfer.source===intent.source&&transfer.destination===intent.destination&&transfer.tokenId.toLowerCase()===registry.tokenId.toLowerCase()&&getAddress(transfer.sender)===getAddress(intent.wallet)&&getAddress(transfer.recipient)===getAddress(intent.recipient);
}
// Pure comparison, not authorization. Inputs must originate from verified
// canonical receipt decoding and authenticated Circle registry evidence.
