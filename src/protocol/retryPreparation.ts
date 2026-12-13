import type {TransferRecord} from './lifecycle';
type Step={name:string;state:string;txHash?:string};
export function prepareCctpRetry(record:TransferRecord,result:{state:string;steps:readonly Step[]}){
 if(!['submitted','recovery-required'].includes(record.state)||!record.sourceTx||record.destinationTx||result.state!=='error')throw new Error('Not an interrupted source-confirmed transfer');
 const burns=result.steps.filter(s=>s.name==='burn');
 if(burns.length!==1||burns[0].state!=='success'||burns[0].txHash!==record.sourceTx)throw new Error('Successful matching burn required');
 const failed=result.steps.filter(s=>s.state==='error');
 if(failed.length!==1||!['fetchAttestation','mint'].includes(failed[0].name))throw new Error('Unsupported recovery step');
 if(result.steps.some(s=>s.name==='mint'&&(s.state==='success'||s.txHash)))throw new Error('Inspect destination transaction before retry');
 return {sourceTx:record.sourceTx,failedStep:failed[0].name,requiresOnchainVerification:true,executionEnabled:false as const};
}
// Candidate SDK result inspection only. Never calls kit.retry or authorizes signing.
