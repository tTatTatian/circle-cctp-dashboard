// Corroboration only: never grants settlement or retry authorization.
export function matchesTransactionPrestate(evidence:{transactionIndexMatched:boolean;configurationStatus:string;nonceStatus:string;traceStatus:string;unrecognizedTransmitterEvents:number}):boolean {
 return evidence.transactionIndexMatched===true&&evidence.configurationStatus==='candidate'&&evidence.nonceStatus==='candidate'&&evidence.traceStatus==='candidate'&&evidence.unrecognizedTransmitterEvents===0;
}
