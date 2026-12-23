import {getAddress,type Hex} from 'viem';
import {decodeCctpxMessageBody} from './cctpxMessage';
import {cctpxServiceAddresses} from './cctpxDecoder';
import type {DecodedTransfer} from './cctpxIntentBinding';
// Bind the emitted message to the decoded direct source call before any destination candidate is considered.
export function assertCctpxSourceMessage(message:Hex,transfer:DecodedTransfer&{minFinalityThreshold:number},environment:keyof typeof cctpxServiceAddresses){
 if(!/^0x[0-9a-f]{682}$/i.test(message))throw new Error('Unsupported CCTPx source message');
 const hex=message.toLowerCase();
 const service='0'.repeat(24)+cctpxServiceAddresses[environment].slice(2).toLowerCase();
 if(hex.slice(2,10)!=='00000001'||Number.parseInt(hex.slice(10,18),16)!==transfer.source||Number.parseInt(hex.slice(18,26),16)!==transfer.destination||hex.slice(90,154)!==service||hex.slice(154,218)!==service||hex.slice(218,282)!=='0'.repeat(64)||Number.parseInt(hex.slice(282,290),16)!==transfer.minFinalityThreshold)throw new Error('Source message header does not match transfer intent');
 const body=decodeCctpxMessageBody(('0x'+hex.slice(298)) as Hex);
 if(body.tokenId!==transfer.tokenId.toLowerCase()||body.amount!==transfer.amount||body.sourceAddress!==getAddress(transfer.sender)||body.destinationAddress!==getAddress(transfer.recipient))throw new Error('Source message body does not match transfer intent');
 return body;
}
