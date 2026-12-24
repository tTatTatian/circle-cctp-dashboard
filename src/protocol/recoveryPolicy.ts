import {getAddress} from 'viem';
import {documentedUsdcNetwork} from './usdcEvmNetworks';
import {inspectJournalRecovery} from './journalRecovery';
type Input=Parameters<typeof inspectJournalRecovery>[2];
export function validateRecoveryRoute(input:Input){
 const src=documentedUsdcNetwork(input.expected.sourceDomain),dst=documentedUsdcNetwork(input.expected.destinationDomain);
 const source=src.chainId,destination=dst.chainId;
 if(source===destination||source!==input.sourceChainId||destination!==input.destinationChainId)throw new Error('Unsupported recovery route');
 if(getAddress(input.expected.burnToken)!==src.token||getAddress(input.destinationToken)!==dst.token)throw new Error('Unexpected native USDC token');
 if(getAddress(input.sourceTransmitter)!==getAddress(src.messageTransmitter)||getAddress(input.destinationTransmitter)!==getAddress(dst.messageTransmitter))throw new Error('Unexpected transmitter');
 return {source,destination,executionEnabled:false as const};
}
export async function inspectRestrictedRecovery(journal:Parameters<typeof inspectJournalRecovery>[0],id:string,input:Input){
 validateRecoveryRoute(input);
 return inspectJournalRecovery(journal,id,input);
}
export function authorizeSdkRetry():never{throw new Error('Retry disabled: audited proxy fingerprints, authenticated transfer intent, token registry and real testnet evidence required');}
// Candidate-only EVM USDC V2 inspection; historical token/contract authentication still pending.
