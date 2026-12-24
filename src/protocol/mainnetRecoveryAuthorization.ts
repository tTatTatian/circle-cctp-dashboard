import {getAddress,verifyMessage,type Hex} from 'viem';
import {authorizationMessage} from './intentAuthorization';
import type {TransferIntent} from './transferIntent';
export function mainnetRecoveryAuthorizationMessage(intent:TransferIntent,id:string,sourceHash:Hex,expiresAt:number){
 if(!/^0x[0-9a-f]{64}$/i.test(sourceHash)||BigInt(sourceHash)===0n)throw Error('Invalid source transaction');
 return [authorizationMessage(intent,id,expiresAt),'Environment: mainnet','Source transaction: '+sourceHash.toLowerCase()].join('\n');
}
export async function verifyMainnetRecoveryAuthorization(intent:TransferIntent,id:string,sourceHash:Hex,expiresAt:number,signature:Hex){
 const now=Math.floor(Date.now()/1000);
 if(!Number.isSafeInteger(expiresAt)||expiresAt<=now||expiresAt>now+86400)throw Error('Expired or excessive authorization lifetime');
 if(!await verifyMessage({address:getAddress(intent.sender),message:mainnetRecoveryAuthorizationMessage(intent,id,sourceHash,expiresAt),signature}))throw Error('Invalid recovery inspection signature');
 return {sourceHash:sourceHash.toLowerCase(),inspectionOnly:true as const,executionEnabled:false as const};
}
// EOA inspection authorization only; no wallet calls, journal advancement or retry.

export type MainnetRecoveryPolicy={speed:'FAST'|'SLOW';maxFee:bigint};
export function boundMainnetRecoveryMessage(intent:TransferIntent,id:string,sourceHash:Hex,expiresAt:number,policy:MainnetRecoveryPolicy){
 if(!['FAST','SLOW'].includes(policy.speed)||typeof policy.maxFee!=='bigint'||policy.maxFee<0n||policy.maxFee>=intent.amount)throw Error('Invalid recovery fee policy');
 return [mainnetRecoveryAuthorizationMessage(intent,id,sourceHash,expiresAt),'Policy version: 2','Protocol: CCTP_V2','Asset: USDC','Speed: '+policy.speed,'Maximum fee (atomic units): '+policy.maxFee.toString()].join('\n');
}
export async function verifyBoundMainnetRecoveryAuthorization(intent:TransferIntent,id:string,sourceHash:Hex,expiresAt:number,policy:MainnetRecoveryPolicy,signature:Hex){
 const now=Math.floor(Date.now()/1000);
 if(!Number.isSafeInteger(expiresAt)||expiresAt<=now||expiresAt>now+86400)throw Error('Expired or excessive authorization lifetime');
 if(!await verifyMessage({address:getAddress(intent.sender),message:boundMainnetRecoveryMessage(intent,id,sourceHash,expiresAt,policy),signature}))throw Error('Invalid bound recovery inspection signature');
 return {sourceHash:sourceHash.toLowerCase(),inspectionOnly:true as const,executionEnabled:false as const};
}
