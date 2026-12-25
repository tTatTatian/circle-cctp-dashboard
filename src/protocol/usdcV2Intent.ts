import {decodeFunctionData,encodeFunctionData,getAddress,pad,parseAbi,type Hex} from 'viem';
import {validateV2Message,type ExpectedBurn} from './settlement';
export const directBurnAbi=parseAbi(['function depositForBurn(uint256 amount,uint32 destinationDomain,bytes32 mintRecipient,address burnToken,bytes32 destinationCaller,uint256 maxFee,uint32 minFinalityThreshold)']);
export const forwardBurnAbi=parseAbi(['function depositForBurnWithHook(uint256 amount,uint32 destinationDomain,bytes32 mintRecipient,address burnToken,bytes32 destinationCaller,uint256 maxFee,uint32 minFinalityThreshold,bytes hookData)']);
// Official Circle direct wallet-delivery v0 frame, with no wrapper or action payload.
export const usdcForwardHook='0x636374702d666f72776172640000000000000000000000000000000000000000' as const;
export type UsdcDelivery='manual'|'forward';
export type DirectUsdcExpected=ExpectedBurn&{wallet:string;sourceMessenger:string;destinationMessenger:string;speed:'FAST'|'SLOW';delivery?:UsdcDelivery};
const bytes32=(address:string)=>pad(getAddress(address),{size:32}).toLowerCase();
const zero='0x'+'00'.repeat(32);
// Only exact direct burns and the documented recipient-only forwarding hook are supported.
export function bindDirectUsdcCalldata(tx:{from:string;to:string|null;input:Hex},expected:DirectUsdcExpected){
 if(getAddress(tx.from)!==getAddress(expected.wallet)||!tx.to||getAddress(tx.to)!==getAddress(expected.sourceMessenger))throw new Error('Source wallet or messenger mismatch');
 const forward=expected.delivery==='forward';
 if(expected.delivery!==undefined&&!['manual','forward'].includes(expected.delivery))throw Error('Unsupported USDC delivery mode');
 const decoded=forward?decodeFunctionData({abi:forwardBurnAbi,data:tx.input}):decodeFunctionData({abi:directBurnAbi,data:tx.input});
 const args=decoded.args;
 if(forward){const d=decodeFunctionData({abi:forwardBurnAbi,data:tx.input});if(d.args[7].toLowerCase()!==usdcForwardHook||encodeFunctionData({abi:forwardBurnAbi,args:d.args}).toLowerCase()!==tx.input.toLowerCase())throw Error('Unsupported forwarding hook');}
 else if(!/^0x[0-9a-fA-F]{456}$/.test(tx.input))throw Error('Unsupported direct burn calldata');
 const [amount,domain,recipient,token,caller,maxFee,threshold]=args;
 const min=expected.speed==='FAST'?1000:expected.speed==='SLOW'?2000:0;
 if(!min||expected.amount<=0n||amount!==expected.amount||domain!==expected.destinationDomain||recipient.toLowerCase()!==bytes32(expected.recipient)||getAddress(token)!==getAddress(expected.burnToken)||caller.toLowerCase()!==zero||threshold!==min||maxFee>=amount)throw new Error('Direct burn intent mismatch');
 return {maxFee,min};
}
export function bindDirectUsdcIntent(tx:{from:string;to:string|null;input:Hex},message:Hex,expected:DirectUsdcExpected){
 const hook=expected.delivery==='forward'?usdcForwardHook.slice(2):'';
 if(!/^0x[0-9a-fA-F]+$/.test(message)||message.length!==754+hook.length||message.slice(754).toLowerCase()!==hook)throw new Error('Unsupported direct burn message or forwarding hook');
 const {maxFee,min}=bindDirectUsdcCalldata(tx,expected);
 const evidence=validateV2Message(message,expected);
 const field=(start:number,end:number)=>('0x'+message.slice(start,end)).toLowerCase();
 const number=(start:number,end:number)=>BigInt(field(start,end));
 if(field(90,154)!==bytes32(expected.sourceMessenger)||field(154,218)!==bytes32(expected.destinationMessenger)||field(218,282)!==zero||field(498,562)!==bytes32(expected.wallet)||number(282,290)!==BigInt(min)||number(290,298)<BigInt(min)||number(562,626)!==maxFee||evidence.feeExecuted>maxFee||evidence.nonce===zero)throw new Error('Attested message intent mismatch');
 return {...evidence,maxFee,executionEnabled:false as const};
}
