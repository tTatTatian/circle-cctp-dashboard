import {type PublicClient,type EIP1193Provider} from 'viem';
import {inspectCctpxForwardEvidence} from './cctpxForwardEvidence';
import {pollCctpxRetry} from './cctpxPollRetry';
import {withRecoveryLock} from './recoveryLock';
type Input=Parameters<typeof inspectCctpxForwardEvidence>[2];
type Result=Parameters<typeof pollCctpxRetry>[0];
// Inspection-only SDK continuation; never authorizes wallet signing or a replacement transfer.
export async function inspectAndPollCctpx(source:PublicClient,destination:PublicClient,provider:EIP1193Provider,input:Input,result:Result){
 return withRecoveryLock(async()=>{
 const evidence=await inspectCctpxForwardEvidence(source,destination,input);
 if(evidence.decision==='inspect-delivery')return {decision:'inspect-delivery' as const,evidence};
 if(!evidence.original.nativeFeePolicy)throw Error('Missing canonical fee evidence');
 const polled=await pollCctpxRetry(result,provider,input.intent.wallet,input.sourceTx);
 return {decision:'polled' as const,evidence,result:polled};
 });
}
// Not a dashboard entry point: persisted SDK route and journal binding still required.
