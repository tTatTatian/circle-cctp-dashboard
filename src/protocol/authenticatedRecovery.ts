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
 const evidence=await inspectRestrictedRecovery(journal,id,input);
 intents.assertMatches(id,intent);
 await verifyIntentAuthorization(intent,id,authorization.expiresAt,authorization.signature);
 return {signed,evidence,executionEnabled:false as const};
}
// Inspection only. Source sender binding, trusted proxy fingerprints and actual SDK retry remain blocked.
