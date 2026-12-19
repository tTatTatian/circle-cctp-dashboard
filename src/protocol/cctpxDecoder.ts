import {decodeFunctionData,parseAbi,getAddress,type Hex} from 'viem';
export const cctpxServiceAddresses={mainnet:'0x431871229103b780868f8C6BB820cd16ECf942BC',testnet:'0x63753E722bd2C2A5DF6EE19C5106662208B81077'} as const;
export const cctpxTransferAbi=parseAbi(['function crossChainTransfer(bytes32 tokenId,uint256 amount,uint32 destinationDomain,bytes destinationAddress,bytes32 destinationCaller,uint32 minFinalityThreshold,(bytes signedQuote,address refundAddress) claim,bool autoExecuteHookData,bytes hookData) payable']);
export function decodeCctpxDirectTransfer(tx:{from:string;to:string|null;input:Hex},environment:keyof typeof cctpxServiceAddresses,source:number){
 if(!tx.to||getAddress(tx.to)!==getAddress(cctpxServiceAddresses[environment]))throw new Error('Unexpected CCTPx service');
 const {args}=decodeFunctionData({abi:cctpxTransferAbi,data:tx.input});
 const [tokenId,amount,destination,destinationAddress,caller,minFinalityThreshold,claim,autoHook,hook]=args;
 if(!/^0x[0-9a-fA-F]{40}$/.test(destinationAddress)&&!/^0x0{24}[0-9a-fA-F]{40}$/.test(destinationAddress))throw new Error('Invalid EVM recipient');
 if(caller!=='0x'+'0'.repeat(64)||autoHook||hook!=='0x'||getAddress(claim.refundAddress)!==getAddress(tx.from))throw new Error('Unsupported transfer options');
 return {sender:getAddress(tx.from),recipient:getAddress('0x'+destinationAddress.slice(-40)),amount,source,destination,tokenId,minFinalityThreshold,signedQuote:claim.signedQuote};
}
// SDK ABI evidence from CI run 49562234251. Direct calls only;
// canonical receipt, registry and deployed code verification remain mandatory.
