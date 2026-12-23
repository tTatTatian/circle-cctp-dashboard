import {BridgeKit,CCTPXBridgingProvider} from '@circle-fin/bridge-kit';
import {getAddress,type EIP1193Provider} from 'viem';
import {connectBrowserWallet} from './walletQuote';
import {readOnlyRecoveryProvider} from './cctpxReadOnlyProvider';
type Result=Parameters<CCTPXBridgingProvider['hasOutstandingTransfer']>[0];
export async function pollCctpxRetry(result:Result,provider:EIP1193Provider,wallet:string,sourceTx:string){
 if(!/^0x[0-9a-fA-F]{64}$/.test(sourceTx)||result.state!=='error')throw new Error('Invalid recovery result');
 const transfers=result.steps.filter(s=>s.name==='transfer');
 const step=transfers[0] as {state:string;txHash?:string;transactionHash?:string}|undefined;
 if(transfers.length!==1||step?.state!=='success'||(step.transactionHash??step.txHash)?.toLowerCase()!==sourceTx.toLowerCase())throw new Error('Source hash mismatch');
 if(step.transactionHash&&step.txHash&&step.transactionHash.toLowerCase()!==step.txHash.toLowerCase())throw new Error('Conflicting SDK hashes');
 const forwards=result.steps.filter(s=>s.name==='forward');
 if(forwards.length>1||forwards.some(s=>{
 const step=s as {state:string;transactionHash?:string;txHash?:string;batchId?:string};
 return step.state==='success'||Boolean(step.transactionHash||step.txHash||step.batchId);
 }))throw new Error('Inspect existing destination evidence before retry');
 const failed=result.steps.filter(s=>s.state==='error');
 if(!failed.length||failed.some(s=>!['fetchAttestation','forward'].includes(s.name)))throw new Error('Not forward-only');
 const protocol=new CCTPXBridgingProvider();
 if(!await protocol.hasOutstandingTransfer(result)||!protocol.supportsRetry(result))throw Error('No resumable forward-only transfer');
 const analysis=protocol.analyzeStepsForRetry(result.steps);
 if(analysis.continuationStep!=='fetchAttestation'&&analysis.continuationStep!=='forward')throw Error('SDK would resume outside the forward-only boundary');
 const {address,adapter}=await connectBrowserWallet(readOnlyRecoveryProvider(provider));
 if(getAddress(address)!==getAddress(wallet))throw new Error('Wallet mismatch');
 return new BridgeKit().retry(result,{from:adapter,to:adapter});
}
// Polling adapter only; wallet signing and sending are denied.
// Dashboard invocation requires independently verified source and registry evidence.
