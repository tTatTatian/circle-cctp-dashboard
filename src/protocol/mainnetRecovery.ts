import {getAddress,type Hex} from 'viem';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
import {inspectRecovery} from './recoveryPipeline';
import {validateRecoveryRoute} from './recoveryPolicy';
import {validateStablecoinAmount} from './bridgeKit';
type Input=Parameters<typeof inspectRecovery>[0];
export async function inspectMainnetTransfer(id:string,input:Input){
 return withRecoveryLock(async()=>{
 const journal=new TransferJournal(window.localStorage,'mainnet');
 const record=journal.list().find(r=>r.id===id);
 if(!record?.sourceTx||!['submitted','recovery-required','delivered'].includes(record.state))throw new Error('No recoverable mainnet transfer');
 const raw=window.localStorage.getItem('circle-mainnet-intent:'+id);
 if(!raw)throw new Error('Missing persisted intent');
 const {route,review}=JSON.parse(raw);
 if(route.asset!=='USDC'||route.protocol!=='CCTP_V2'||route.source!==input.expected.sourceDomain||route.destination!==input.expected.destinationDomain||validateStablecoinAmount(review.amount)!==input.expected.amount||getAddress(review.recipient)!==getAddress(input.expected.recipient))throw new Error('Intent mismatch');
 if(record.sourceTx.toLowerCase()!==input.sourceHash.toLowerCase()||record.destinationTx&&record.destinationTx.toLowerCase()!==input.destinationHash?.toLowerCase())throw new Error('Journal hash mismatch');
 validateRecoveryRoute(input);
 const tx=await input.source.getTransaction({hash:record.sourceTx as Hex});
 if(getAddress(tx.from)!==getAddress(review.wallet))throw new Error('Source wallet mismatch');
 return inspectRecovery(input);
 });
}
// Read-only candidate evidence. Local storage is not authenticated; audited contract
// fingerprints and independent receipt fixtures are required before journal advancement.
