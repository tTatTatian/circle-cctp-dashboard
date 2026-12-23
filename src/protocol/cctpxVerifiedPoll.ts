import {requireCanonicalRetryConfiguration,requireBoundRetrySteps} from './cctpxRetryConfiguration';
import {destinationReceiptClients} from './cctpxDestinationRpc';
import {getAddress,parseUnits,type PublicClient,type EIP1193Provider} from 'viem';
import {inspectCctpxForwardEvidence} from './cctpxForwardEvidence';
import {pollCctpxRetry} from './cctpxPollRetry';
import {lookupCctpxAttestation} from './cctpxAttestationLookup';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
type Input=Parameters<typeof inspectCctpxForwardEvidence>[2];
type Result=Parameters<typeof pollCctpxRetry>[0];
// Inspection-only SDK continuation; never authorizes wallet signing or a replacement transfer.
export async function inspectAndPollCctpx(source:PublicClient,destination:PublicClient,provider:EIP1193Provider,id:string){
 return withRecoveryLock(async()=>{
 const storage=window.localStorage;
 const record=new TransferJournal(storage,'mainnet').list().find(r=>r.id===id);
 if(!record?.sourceTx||!/^0x[0-9a-fA-F]{64}$/.test(record.sourceTx)||record.destinationTx||!['submitted','recovery-required'].includes(record.state))throw Error('No eligible journal recovery');
 const saved=JSON.parse(storage.getItem('circle-mainnet-intent:'+id)??'null');
 if(saved?.route?.asset!=='EURC'||saved.route.protocol!=='CCTPX')throw Error('Invalid recovery route');
 if(![0,6].includes(saved.route.source)||![0,6].includes(saved.route.destination)||saved.route.source===saved.route.destination||!['FAST','SLOW'].includes(saved.route.speed))throw Error('Unsupported saved recovery route');
 const raw=storage.getItem('circle-mainnet-result:'+id);
 if(!raw)throw Error('Missing SDK recovery result');
 const result=JSON.parse(raw) as Result;
 if(result.token?.toLowerCase()!=='0x6ca9e29fa53becc29becaf4a90b9ca7a995ad4d2234880da13ca38c657fb241c')throw Error('SDK EURC token ID mismatch');
 if(!Array.isArray(result.steps)||result.state!=='error')throw Error('Invalid persisted SDK recovery result');
 if(typeof result.amount!=='string'||!/^\d+(\.\d{1,6})?$/.test(result.amount)||parseUnits(result.amount,6)!==parseUnits(saved.review.amount,6))throw Error('SDK amount mismatch');
 if(getAddress(result.source.address)!==getAddress(saved.review.wallet)||getAddress(result.destination.recipientAddress??result.destination.address)!==getAddress(saved.review.recipient))throw Error('SDK wallet or recipient mismatch');
 if(result.config?.transferSpeed!==saved.route.speed)throw Error('SDK speed mismatch');
 requireCanonicalRetryConfiguration(result,saved.route.source,saved.route.destination,saved.route.speed);
 const chainId=(domain:number)=>domain===0?1:8453;
 for(const [chain,domain] of [[result.source.chain,saved.route.source],[result.destination.chain,saved.route.destination]] as const){
 if(chain.type!=='evm'||chain.isTestnet!==false||chain.chainId!==chainId(domain)||chain.cctp?.domain!==domain)throw Error('SDK network identity mismatch');
 }
 const attested=await lookupCctpxAttestation(saved.route.source,record.sourceTx as Input['sourceTx']);
 if(!attested)return {decision:'await-attestation' as const};
 requireBoundRetrySteps(result.steps,attested);
 const input:Input={sourceTx:record.sourceTx as Input['sourceTx'],message:attested.message,attestation:attested.attestation,intent:{wallet:saved.review.wallet,recipient:saved.review.recipient,amount:saved.review.amount,source:saved.route.source,destination:saved.route.destination}};
 const evidence=await inspectCctpxForwardEvidence(source,destination,input);
 const sourcePeers=destinationReceiptClients(saved.route.source).clients,destinationPeers=destinationReceiptClients(saved.route.destination).clients;
 if(sourcePeers.length<2||destinationPeers.length<2)throw Error('Independent RPC observations unavailable');
 const corroboration=await Promise.all(sourcePeers.map((client,i)=>inspectCctpxForwardEvidence(client,destinationPeers[i],input)));
 if(corroboration.some(e=>e.original.blockHash!==evidence.original.blockHash||e.original.messageHash!==evidence.original.messageHash||e.attestation.nonce!==evidence.attestation.nonce||e.decision!==evidence.decision))throw Error('Independent RPC observations disagree');
 if(evidence.decision==='inspect-delivery')return {decision:'inspect-delivery' as const,evidence};
 if(!evidence.original.nativeFeePolicy)throw Error('Missing canonical fee evidence');
 if(evidence.original.nativeFeePolicy.preFinalityRequested!==(saved.route.speed==='FAST'))throw Error('Original transfer speed mismatch');
 const polled=await pollCctpxRetry(result,provider,input.intent.wallet,input.sourceTx);
 const fresh=new TransferJournal(storage,'mainnet').list().find(r=>r.id===id);
 if(!fresh||fresh.state!==record.state||fresh.sourceTx!==record.sourceTx||fresh.destinationTx||storage.getItem('circle-mainnet-result:'+id)!==raw)throw Error('Recovery record changed during polling');
 storage.setItem('circle-mainnet-result:'+id,JSON.stringify(polled,(_k,v)=>typeof v==='bigint'?v.toString():v));
 return {decision:'polled' as const,evidence,result:polled};
 });
}
// Dashboard scheduling and full SDK configuration authentication remain required.
