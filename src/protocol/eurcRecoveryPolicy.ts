// CCTPx uses transfer/forward, not CCTP burn/mint. Never rebroadcast a transfer.
export type EurcRecoveryDecision='inspect'|'retry-forward'|'verify-settlement';
export function classifyEurcRecovery(evidence:{sourceTx?:string;batchId?:string;state?:string;sourceVerified:boolean}):EurcRecoveryDecision{
 if(!evidence.sourceTx||!/^0x[0-9a-fA-F]{64}$/.test(evidence.sourceTx)||!evidence.sourceVerified)return 'inspect';
 return evidence.state==='success'?'verify-settlement':'retry-forward';
}
