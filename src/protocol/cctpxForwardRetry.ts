import {BridgeKit,CCTPXBridgingProvider} from '@circle-fin/bridge-kit';
import {getAddress,type EIP1193Provider} from 'viem';
import {connectBrowserWallet} from './walletQuote';
import {readOnlyRecoveryProvider} from './cctpxReadOnlyProvider';
import {prepareCctpxRetry} from './cctpxRetryPolicy';
type Result=Parameters<CCTPXBridgingProvider['hasOutstandingTransfer']>[0];
export async function pollCctpxForwardRetry(provider:EIP1193Provider,result:Result,input:Parameters<typeof prepareCctpxRetry>[0],wallet:string){
 prepareCctpxRetry({...input,resultState:result.state,steps:result.steps});
 const protocol=new CCTPXBridgingProvider();
 if(!protocol.hasOutstandingTransfer(result)||!protocol.supportsRetry(result))throw new Error('No resumable source transfer');
 const analysis=protocol.analyzeStepsForRetry(result.steps);
 if(analysis.continuationStep!=='fetchAttestation'&&analysis.continuationStep!=='forward')throw new Error('Not a destination polling continuation');
 const {address,adapter}=await connectBrowserWallet(readOnlyRecoveryProvider(provider));
 if(getAddress(address)!==getAddress(wallet))throw new Error('Wallet changed');
 return new BridgeKit().retry(result,{from:adapter,to:adapter});
}
// Read-only wallet polling; no approval, signing or broadcast allowed.
// Not exposed to dashboard until independently verified source evidence is wired.
