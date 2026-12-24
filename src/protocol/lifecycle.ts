export type TransferState='draft'|'quoted'|'authorized'|'submitted'|'recovery-required'|'delivered'|'settled'|'cancelled'|'failed';
export type RevertedTransactionEvidence={hash:string;blockHash:string;blockNumber:string};
export type RevertedMintEvidence=RevertedTransactionEvidence&{nonce:string;attempt:string};
export type TransferRecord={id:string;state:TransferState;sourceTx?:string;destinationTx?:string;sourceRevert?:RevertedTransactionEvidence;revertedMints?:RevertedMintEvidence[]};
const allowed:Record<TransferState,readonly TransferState[]>={draft:['quoted'],quoted:['authorized'],authorized:['submitted'],submitted:['recovery-required','delivered','settled','cancelled'],'recovery-required':['delivered','settled','cancelled'],delivered:['settled','recovery-required'],settled:[],cancelled:[],failed:[]};
export function transition(record:TransferRecord,next:TransferState):TransferRecord {
 if(!allowed[record.state].includes(next)) throw new Error('Invalid transfer transition');
 if(next==='cancelled'&&(record.sourceTx||record.destinationTx))throw new Error('Cannot cancel broadcast transfer');
 if((next==='settled'||next==='delivered')&&(!record.destinationTx||next==='delivered'&&!record.sourceTx)) throw new Error('Destination transaction evidence required');
 return {...record,state:next};
}
export function assertNewSubmission(record:TransferRecord){
 if(record.state!=='authorized'||record.sourceTx||record.destinationTx) throw new Error('New submission blocked; inspect existing transfer');
}
export function executionGuard():never {throw new Error('Execution disabled pending wallet, persistence, route and settlement verification');}
