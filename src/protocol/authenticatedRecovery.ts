import {getAddress,type Hex} from 'viem';
import {verifyIntentAuthorization} from './intentAuthorization';
import type {TransferIntent} from './transferIntent';
import type {IntentJournal} from './intentJournal';
import {inspectRestrictedRecovery} from './recoveryPolicy';
type Input=Parameters<typeof inspectRestrictedRecovery>[2];
export async function inspectAuthenticatedRecovery(journal:Parameters<typeof inspectRestrictedRecovery>[0],intents:IntentJournal,id:string,intent:TransferIntent,authorization:{expiresAt:number;signature:Hex},input:Input){
 const signed=await verifyIntentAuthorization(intent,id,authorization.expiresAt,authorization.signature);
 intents.assertMatches(id,intent);
 const e=input.expected;
 if(e.sourceDomain!==intent.sourceDomain||e.destinationDomain!==intent.destinationDomain||e.amount!==intent.amount||getAddress(e.recipient)!==getAddress(intent.recipient)||getAddress(e.burnToken)!==getAddress(intent.burnToken)||getAddress(input.destinationToken)!==getAddress(intent.destinationToken))throw new Error('Recovery differs from signed intent');
 // Direct EOA transfers only: V2 burn body messageSender is bytes 248..279.
 if(!/^0x(?:[0-9a-fA-F]{2})+$/.test(input.message)||input.message.length<754)throw new Error('Invalid burn message');
 const senderField=input.message.slice(2+248*2,2+280*2);
 if(!/^0{24}[0-9a-fA-F]{40}$/.test(senderField)||getAddress('0x'+senderField.slice(24).toLowerCase())!==getAddress(intent.sender))throw new Error('Burn sender mismatch');
 const tx=await input.source.getTransaction({hash:input.sourceHash});
 if(tx.hash.toLowerCase()!==input.sourceHash.toLowerCase()||getAddress(tx.from)!==getAddress(intent.sender))throw new Error('Source wallet mismatch');
 const evidence=await inspectRestrictedRecovery(journal,id,input);
 intents.assertMatches(id,intent);
 await verifyIntentAuthorization(intent,id,authorization.expiresAt,authorization.signature);
 return {signed,evidence,executionEnabled:false as const};
}
// Inspection only. Official sender offset verification, trusted proxy fingerprints and actual SDK retry remain blocked.
