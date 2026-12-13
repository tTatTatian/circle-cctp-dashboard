import {getAddress,verifyMessage,type Hex} from 'viem';
import {fingerprintIntent,type TransferIntent} from './transferIntent';
export function authorizationMessage(intent:TransferIntent,id:string,expiresAt:number){
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id)||!Number.isSafeInteger(expiresAt)||expiresAt<=0)throw new Error('Invalid authorization scope');
 return ['Circle CCTP Dashboard: recovery inspection only','No transaction or spending authorization','Transfer ID: '+id,'Intent: '+fingerprintIntent(intent),'Expires (Unix seconds): '+expiresAt].join('\n');
}
export async function verifyIntentAuthorization(intent:TransferIntent,id:string,expiresAt:number,signature:Hex){
 const now=Math.floor(Date.now()/1000);
 if(expiresAt<=now||expiresAt>now+86400)throw new Error('Expired or excessive authorization lifetime');
 if(!await verifyMessage({address:getAddress(intent.sender),message:authorizationMessage(intent,id,expiresAt),signature}))throw new Error('Invalid wallet authorization');
 return {fingerprint:fingerprintIntent(intent),inspectionOnly:true as const,executionEnabled:false as const};
}
// EOA signatures only. No ERC-1271, spending permission, transaction authorization or retry.
