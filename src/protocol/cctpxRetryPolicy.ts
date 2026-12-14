export function prepareCctpxRetry(input:{sourceTx:string;verifiedSourceTx:string;intentBound:boolean;registryVerified:boolean;destinationDelivered:boolean;resultState:string;steps:readonly {name:string;state:string;txHash?:string;transactionHash?:string;batchId?:string}[]}){
 const hash=input.sourceTx.toLowerCase();
 if(!/^0x[0-9a-f]{64}$/.test(hash)||input.verifiedSourceTx.toLowerCase()!==hash||!input.intentBound||!input.registryVerified||input.destinationDelivered||input.resultState!=='error')throw new Error('Recovery evidence incomplete');
 const transfers=input.steps.filter(s=>s.name==='transfer');
 if(transfers.length!==1||transfers[0].state!=='success')throw new Error('Original transfer not confirmed');
 const transfer=transfers[0];
 if((transfer.transactionHash??transfer.txHash)?.toLowerCase()!==hash)throw new Error('Missing or conflicting transfer hash');
 if(transfer.transactionHash&&transfer.txHash&&transfer.transactionHash.toLowerCase()!==transfer.txHash.toLowerCase())throw new Error('Conflicting SDK hashes');
 const failed=input.steps.filter(s=>s.state==='error');
 if(!failed.length||failed.some(s=>!['fetchAttestation','forward'].includes(s.name)))throw new Error('Not a forward-only failure');
 return {sourceTx:hash,decision:'forward-retry-candidate',executionAuthorized:false as const,replacementAllowed:false as const};
}
// Pure policy only. Boolean inputs are not trusted evidence or authorization.
