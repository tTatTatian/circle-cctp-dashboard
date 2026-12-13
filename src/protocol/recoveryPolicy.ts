import {getAddress} from 'viem';
import {documentedMainnetContracts} from './trustedContracts';
import {inspectJournalRecovery} from './journalRecovery';
type Input=Parameters<typeof inspectJournalRecovery>[2];
const chains=new Map([[0,1],[6,8453]]);
export function validateRecoveryRoute(input:Input){
 const source=chains.get(input.expected.sourceDomain),destination=chains.get(input.expected.destinationDomain);
 if(!source||!destination||source===destination||source!==input.sourceChainId||destination!==input.destinationChainId)throw new Error('Unsupported recovery route');
 const src=documentedMainnetContracts(input.expected.sourceDomain),dst=documentedMainnetContracts(input.expected.destinationDomain);
 if(getAddress(input.sourceTransmitter)!==getAddress(src.messageTransmitter)||getAddress(input.destinationTransmitter)!==getAddress(dst.messageTransmitter))throw new Error('Unexpected transmitter');
 return {source,destination,executionEnabled:false as const};
}
export async function inspectRestrictedRecovery(journal:Parameters<typeof inspectJournalRecovery>[0],id:string,input:Input){
 validateRecoveryRoute(input);
 return inspectJournalRecovery(journal,id,input);
}
export function authorizeSdkRetry():never{throw new Error('Retry disabled: audited proxy fingerprints, authenticated transfer intent, token registry and real testnet evidence required');}
// Initial scope Ethereum/Base USDC V2 inspection only; token and intent authentication still pending.
