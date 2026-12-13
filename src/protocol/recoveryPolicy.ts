import {getAddress} from 'viem';
import {documentedMainnetContracts} from './trustedContracts';
import {inspectJournalRecovery} from './journalRecovery';
type Input=Parameters<typeof inspectJournalRecovery>[2];
const chains=new Map([[0,1],[6,8453]]);
// Native USDC mainnet address snapshot; independently verify before execution.
const tokens=new Map([[0,'0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'],[6,'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913']]);
export function validateRecoveryRoute(input:Input){
 const source=chains.get(input.expected.sourceDomain),destination=chains.get(input.expected.destinationDomain);
 if(!source||!destination||source===destination||source!==input.sourceChainId||destination!==input.destinationChainId)throw new Error('Unsupported recovery route');
 const sourceToken=tokens.get(input.expected.sourceDomain),destinationToken=tokens.get(input.expected.destinationDomain);
 if(!sourceToken||!destinationToken||getAddress(input.expected.burnToken)!==getAddress(sourceToken.toLowerCase())||getAddress(input.destinationToken)!==getAddress(destinationToken.toLowerCase()))throw new Error('Unexpected native USDC token');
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
