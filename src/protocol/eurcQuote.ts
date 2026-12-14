import {BridgeKit,CCTPXBridgingProvider,type BridgeParams} from '@circle-fin/bridge-kit';
import {discoverSpeedQuotes} from './speedQuotes';
type BridgeResult=Parameters<CCTPXBridgingProvider['hasOutstandingTransfer']>[0];
export function quoteEurc(params:BridgeParams){
 return discoverSpeedQuotes({...params,token:'EURC'});
}
// SDK outstanding-transfer inspection is read-only. A batch without a
// transaction hash must never authorize a replacement transfer.
export async function inspectEurcOutstanding(result:BridgeResult){
 const outstanding=await new CCTPXBridgingProvider().hasOutstandingTransfer(result);
 return {outstanding,executionEnabled:false as const};
}
