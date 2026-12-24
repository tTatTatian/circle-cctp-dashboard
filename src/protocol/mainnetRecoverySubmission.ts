import {decodeFunctionData,encodeFunctionData,getAddress,parseAbi,type Hex} from 'viem';
const abi=parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']);
export function validateRecoveryMint(tx:{from:string;to:string;data:Hex;value?:string},expected:{wallet:string;transmitter:string;message:Hex;attestation:Hex}){
 if(getAddress(tx.from)!==getAddress(expected.wallet)||getAddress(tx.to)!==getAddress(expected.transmitter)||tx.value!==undefined&&tx.value!=='0x0'&&tx.value!=='0x00')throw Error('Recovery mint envelope mismatch');
 const decoded=decodeFunctionData({abi,data:tx.data});
 const [message,attestation]=decoded.args;
 if(message.toLowerCase()!==expected.message.toLowerCase()||attestation.toLowerCase()!==expected.attestation.toLowerCase()||encodeFunctionData({abi,args:[message,attestation]}).toLowerCase()!==tx.data.toLowerCase())throw Error('Recovery mint calldata mismatch');
 return {message,attestation,executionAuthorized:false as const};
}
// Pure validation only. No provider, signing, submission or retry authorization.
