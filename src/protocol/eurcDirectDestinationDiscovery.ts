import {getAddress,parseAbiItem,type Hex} from 'viem';
import {TransferJournal} from './journal';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import {inspectCctpxSourceForReconciliation,requireMatchingSource} from './cctpxVerifiedSource';
import {lookupCctpxAttestation} from './cctpxAttestationLookup';
import {extractCandidateAttestedNonce} from './cctpxMessageIdentity';
import {documentedMainnetContracts} from './trustedContracts';
import {independentRead} from './conventionalRpc';
import {requireAgreement} from './conventionalCctp';
const event=parseAbiItem('event MessageReceived(address indexed caller,uint32 sourceDomain,bytes32 indexed nonce,bytes32 sender,uint32 indexed finalityThresholdExecuted,bytes messageBody)');
const hash=(x:unknown):x is Hex=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x);
export function eurcDestinationRanges(end:bigint,lookback:number){
 if(end<0n||!Number.isSafeInteger(lookback)||lookback<1||lookback>10000)throw Error('Select a destination scan between 1 and 10,000 blocks');
 const floor=end>=BigInt(lookback-1)?end-BigInt(lookback-1):0n;
 const ranges:{fromBlock:bigint;toBlock:bigint}[]=[];
 let upper=end;
 for(;;){const lower=upper-499n>floor?upper-499n:floor;ranges.push({fromBlock:lower,toBlock:upper});if(lower===floor)break;upper=lower-1n;}
 return ranges;
}
export async function discoverDirectEurcDestination(id:string,wallet:string,lookback=2000,onProgress?:(done:number,total:number)=>void){
 const storage=window.localStorage,journal=new TransferJournal(storage,'mainnet');
 const record=journal.outstanding().find(r=>r.id===id);
 const key='circle-mainnet-intent:'+id,raw=storage.getItem(key),saved=JSON.parse(raw??'null');
 if(!record||!hash(record.sourceTx)||saved?.adapter!=='eurc-direct-v1'||!['SLOW','FAST'].includes(saved.route?.speed)||getAddress(saved.review?.wallet)!==getAddress(wallet)||getAddress(saved.review.recipient)!==getAddress(wallet))throw Error('Original connected EURC source transaction required');
 const source=saved.route.source,destination=saved.route.destination;
 if(![0,6].includes(source)||destination!==(source===6?0:6))throw Error('Unsupported source/destination');
 const intent={wallet:getAddress(wallet),recipient:getAddress(wallet),amount:saved.review.amount,source,destination};
 const registry=await fetchMainnetEurcRegistry(source,destination);
 const sourceTx=record.sourceTx.toLowerCase() as Hex;
 const original=requireMatchingSource(await independentRead(source,'EURC destination discovery source',c=>inspectCctpxSourceForReconciliation(c,{hash:sourceTx,chainId:source===6?8453:1,intent,registry,speed:saved.route.speed}),60000));
 const attestation=await lookupCctpxAttestation(source,sourceTx);
 if(!attestation)throw Error('Awaiting official Circle attestation');
 const bound=extractCandidateAttestedNonce(original.sourceMessage,attestation.message);
 if(bound.destinationDomain!==destination)throw Error('Destination nonce domain mismatch');
 const nonce=bound.nonce;
 const heads=await independentRead(destination,'EURC destination discovery head',async c=>{const b=await c.getBlock({blockTag:'finalized'});if(b.number===null||!b.hash)throw Error('Finalized destination head unavailable');return b.number;});
 const anchor=heads[0]<heads[1]?heads[0]:heads[1],ranges=eurcDestinationRanges(anchor,lookback);
 const transmitter=getAddress(documentedMainnetContracts(destination).messageTransmitter);
 const total=Number(ranges[0].toBlock-ranges[ranges.length-1].fromBlock+1n);let done=0;
 for(const range of ranges){
  const candidates=requireAgreement(await independentRead(destination,'EURC destination nonce indexed logs',async c=>{
   const logs=await c.getLogs({address:transmitter,event,args:{nonce},...range,strict:true});
   return [...new Set(logs.filter(l=>l.args.sourceDomain===source&&l.args.nonce?.toLowerCase()===nonce.toLowerCase()).flatMap(l=>l.transactionHash?[l.transactionHash.toLowerCase() as Hex]:[]))].sort();
  },30000));
  done+=Number(range.toBlock-range.fromBlock+1n);onProgress?.(done,total);
  if(storage.getItem(key)!==raw||journal.outstanding().find(r=>r.id===id)?.sourceTx!==record.sourceTx)throw Error('Original EURC intent changed during discovery');
  if(candidates.length>1)throw Error('Ambiguous destination nonce logs; inspect manually');
  if(candidates.length===1)return {candidate:candidates[0],done,total,settlementVerified:false as const};
 }
 return {candidate:undefined,done,total,settlementVerified:false as const};
}
// Read-only candidate search. Never signs, retries, or marks a transfer settled.
