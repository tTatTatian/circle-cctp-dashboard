import type {BridgeKit} from '@circle-fin/bridge-kit';
import type {TransferJournal} from './journal';
// Use a dedicated kit instance for each transfer; never share listeners across transfers.
export function attachCctpTracking(kit:BridgeKit,journal:TransferJournal,id:string,onTrackingError:(error:unknown)=>void){
 kit.on('burn',payload=>{try{if(payload.values.txHash)journal.recordHash(id,'sourceTx',payload.values.txHash);}catch(error){onTrackingError(error);}});
 kit.on('mint',payload=>{try{if(payload.values.txHash)journal.recordHash(id,'destinationTx',payload.values.txHash);}catch(error){onTrackingError(error);}});
}
// Event hashes are recovery hints, not settlement proof. No bridge or retry invocation.
