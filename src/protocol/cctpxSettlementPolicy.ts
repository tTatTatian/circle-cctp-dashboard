import type {TransferRecord} from './lifecycle';
import type {inspectJournalEurcEvidence} from './cctpxRecoveryEvidence';
type FullEvidence=Awaited<ReturnType<typeof inspectJournalEurcEvidence>>;
type Evidence=Pick<FullEvidence,'id'|'sourceTx'|'authenticatedCandidate'>&{tokenDelivery:{evidence?:Pick<NonNullable<FullEvidence['tokenDelivery']['evidence']>,'destinationTx'|'finalityVerified'|'tokenDeliveryMatched'>}};
// A candidate is useful for reconciliation, but cannot authorize a journal mutation.
export function inspectEurcSettlementPolicy(record:TransferRecord,evidence:Evidence){
 const bound=record.id===evidence.id&&!!record.sourceTx&&record.sourceTx.toLowerCase()===evidence.sourceTx.toLowerCase()&&!!record.destinationTx&&record.destinationTx.toLowerCase()===evidence.tokenDelivery.evidence?.destinationTx?.toLowerCase();
 const candidate=bound&&['submitted','recovery-required','delivered'].includes(record.state)&&evidence.authenticatedCandidate===true&&evidence.tokenDelivery.evidence?.finalityVerified===true&&evidence.tokenDelivery.evidence?.tokenDeliveryMatched===true;
 return {candidate,settlementAuthorized:false as const,retryAuthorized:false as const};
}
