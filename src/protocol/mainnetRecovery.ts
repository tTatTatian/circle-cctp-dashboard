import {verifyBoundMainnetRecoveryAuthorization} from './mainnetRecoveryAuthorization';
import {verifyNativeUsdcIdentity} from './usdcTokenIdentity';
import {missingUsdcSettlementEvidence} from './mainnetUsdcSettlementPolicy';
import {inspectHistoricalAttestation} from './cctpxHistoricalAttestation';
import {verifyCctpxDestinationTransmitter} from './cctpxContractIdentity';
import {documentedUsdcNetwork} from './usdcEvmNetworks';
import {pacedFetch} from './cctpxDestinationRpc';
import {selectRoute} from './routing';
import {validateRecoveryMint} from './mainnetRecoverySubmission';
import {getAddress,encodeFunctionData,parseAbi,createPublicClient,http,type Hex} from 'viem';
import {TransferJournal} from './journal';
import {withRecoveryLock} from './recoveryLock';
import {inspectRecovery} from './recoveryPipeline';
import {validateRecoveryRoute} from './recoveryPolicy';
import {bindDirectUsdcIntent} from './usdcV2Intent';
import {documentedMainnetContracts} from './trustedContracts';
import {validateStablecoinAmount} from './bridgeKit';
type Input=Parameters<typeof inspectRecovery>[0];
export async function inspectMainnetTransfer(id:string,input:Input,authorization?:{expiresAt:number;signature:Hex}){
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
 if(route.speed==='FAST'&&!selectRoute('USDC',route.source,route.destination).fast)throw Error('Fast transfer is not documented for source network');
 const tx=await input.source.getTransaction({hash:record.sourceTx as Hex});
 if(tx.hash.toLowerCase()!==record.sourceTx.toLowerCase()||!tx.blockHash||tx.blockNumber===null)throw new Error('Source transaction identity mismatch');
 const receipt=await input.source.getTransactionReceipt({hash:record.sourceTx as Hex});
 if(receipt.blockHash!==tx.blockHash||receipt.blockNumber!==tx.blockNumber||receipt.transactionHash.toLowerCase()!==record.sourceTx.toLowerCase())throw new Error('Source transaction and receipt mismatch');
 const bound=bindDirectUsdcIntent(tx,input.message,{...input.expected,wallet:review.wallet,sourceMessenger:documentedMainnetContracts(route.source).tokenMessenger,destinationMessenger:documentedMainnetContracts(route.destination).tokenMessenger,speed:route.speed});
 const src=documentedUsdcNetwork(route.source),dst=documentedUsdcNetwork(route.destination);
 const peers=(n:typeof src)=>[...new Map(n.urls.map(url=>[new URL(url).hostname,url])).values()].slice(0,2).map(url=>createPublicClient({transport:http(url,{timeout:60000,retryCount:0,fetchFn:pacedFetch(url)})}));
 const sources=peers(src),destinations=peers(dst);
 if(sources.length!==2||destinations.length!==2)throw Error('Independent recovery RPCs unavailable');
 if(getAddress(input.expected.burnToken)!==getAddress(src.token)||getAddress(input.destinationToken)!==getAddress(dst.token)||getAddress(input.sourceTransmitter)!==getAddress(src.messageTransmitter)||getAddress(input.destinationTransmitter)!==getAddress(dst.messageTransmitter)||input.sourceChainId!==src.chainId||input.destinationChainId!==dst.chainId)throw Error('Recovery input differs from documented native USDC route');
 const sourceTransactions=await Promise.all(sources.map(async client=>{
 const original=await client.getTransaction({hash:record.sourceTx as Hex});
 if(original.hash.toLowerCase()!==record.sourceTx!.toLowerCase()||original.blockHash!==tx.blockHash||original.blockNumber!==tx.blockNumber||original.value!==0n||original.input.toLowerCase()!==tx.input.toLowerCase()||getAddress(original.from)!==getAddress(tx.from)||!original.to||!tx.to||getAddress(original.to)!==getAddress(tx.to))throw Error('Independent source burn transaction disagreement');
 return original.hash;
 }));
 if(sourceTransactions.length!==2)throw Error('Source transaction quorum unavailable');
 const observations=await Promise.all(sources.map((source,i)=>inspectRecovery({...input,source,destination:destinations[i]})));
 const evidence=observations[0];
 const comparable=(e:typeof evidence)=>JSON.stringify({status:e.status,source:e.source,assessment:e.assessment,consumed:e.nonce.consumed,...('binding' in e?{binding:e.binding,mint:e.mint}:{})},(_,v)=>typeof v==='bigint'?v.toString():v);
 if(comparable(evidence)!==comparable(observations[1]))throw Error('Independent recovery evidence disagrees');
 const sourceIdentities=evidence.source.finalityVerified?await Promise.all(sources.map(client=>verifyCctpxDestinationTransmitter(client,src.domain,evidence.source.blockNumber))):null;
 if(sourceIdentities&&sourceIdentities[0].blockHash!==sourceIdentities[1].blockHash)throw Error('Source transmitter identity block disagreement');
 const identityBlock=evidence.binding?.finalityVerified?evidence.binding.blockNumber:observations.reduce((min,e)=>e.nonce.blockNumber<min?e.nonce.blockNumber:min,evidence.nonce.blockNumber);
 const identities=await Promise.all(destinations.map(client=>verifyCctpxDestinationTransmitter(client,dst.domain,identityBlock)));
 if(identities[0].blockHash!==identities[1].blockHash)throw Error('Destination contract identity block disagreement');
 const historical=input.destinationHash&&evidence.status==='candidate-settlement-evidence'?await Promise.all(destinations.map(client=>inspectHistoricalAttestation(client,{hash:input.destinationHash!,chainId:dst.chainId,domain:dst.domain,message:input.message,attestation:input.attestation}))):null;
 if(historical&&(historical[0].blockHash!==historical[1].blockHash||historical[0].nonce!==historical[1].nonce||historical[0].threshold!==historical[1].threshold||JSON.stringify(historical[0].signers)!==JSON.stringify(historical[1].signers)))throw Error('Historical attestation evidence disagreement');
 const historicalTraceCorroborated=historical?.every(x=>x.transactionPrestateMatched&&x.transactionIndexMatched&&x.nonceUnusedAtParent&&x.nonceConsumed)===true;
 if(historical&&historical[0].targetIndex!==historical[1].targetIndex)throw Error('Historical transaction index disagreement');
 const historicalTraceStatus=historical===null?'not-requested':historicalTraceCorroborated?'corroborated':historical.some(x=>x.traceEvidence.status==='mismatch'||x.configurationPrestate.status==='mismatch'||x.nonceStorage.status==='mismatch')?'conflicting':'incomplete';
 const tokenIdentities=evidence.source.finalityVerified&&evidence.binding?.finalityVerified?await Promise.all([
 ...sources.map(client=>verifyNativeUsdcIdentity(client,src.domain,evidence.source.blockNumber)),
 ...destinations.map(client=>verifyNativeUsdcIdentity(client,dst.domain,identityBlock))
 ]):null;
 if(tokenIdentities&&(tokenIdentities[0].blockHash!==sourceIdentities?.[0].blockHash||tokenIdentities[1].blockHash!==sourceIdentities?.[1].blockHash||tokenIdentities[2].blockHash!==identities[0].blockHash||tokenIdentities[3].blockHash!==identities[1].blockHash))throw Error('Token and transmitter identity block disagreement');
 const deliveryTransactions=input.destinationHash&&evidence.status==='candidate-settlement-evidence'?await Promise.all(destinations.map(async client=>{
 const hash=input.destinationHash!;
 const tx=await client.getTransaction({hash});
 const receipt=await client.getTransactionReceipt({hash});
 const expectedData=encodeFunctionData({abi:parseAbi(['function receiveMessage(bytes,bytes) returns (bool)']),args:[input.message,input.attestation]});
 if(tx.hash.toLowerCase()!==hash.toLowerCase()||receipt.transactionHash.toLowerCase()!==hash.toLowerCase()||receipt.status!=='success'||!tx.to||getAddress(tx.to)!==getAddress(dst.messageTransmitter)||tx.value!==0n||tx.input.toLowerCase()!==expectedData.toLowerCase()||tx.blockHash!==receipt.blockHash||tx.blockNumber!==receipt.blockNumber||receipt.blockHash!==identities[0].blockHash||receipt.blockNumber!==identityBlock)throw Error('Exact direct destination delivery mismatch');
 return {hash:tx.hash,blockHash:receipt.blockHash,transactionIndex:receipt.transactionIndex};
 })):null;
 if(deliveryTransactions&&JSON.stringify(deliveryTransactions[0])!==JSON.stringify(deliveryTransactions[1]))throw Error('Destination transaction identity disagreement');
 const authorizationEvidence=authorization?await verifyBoundMainnetRecoveryAuthorization({
 sourceDomain:src.domain,destinationDomain:dst.domain,sender:getAddress(review.wallet),recipient:getAddress(review.recipient),burnToken:src.token,destinationToken:dst.token,amount:input.expected.amount
 },id,record.sourceTx as Hex,authorization.expiresAt,{speed:route.speed,maxFee:bound.maxFee},authorization.signature):null;
 const missingSettlementEvidence=missingUsdcSettlementEvidence({
 sourceFinalized:evidence.source.finalityVerified,
 destinationFinalized:evidence.status==='candidate-settlement-evidence',
 sourceIdentityVerified:sourceIdentities?.every(x=>x.identityVerified)===true,
 destinationIdentityVerified:identities.every(x=>x.identityVerified),
 independentReceiptAgreement:true,
 nonceConsumed:evidence.nonce.consumed,
 historicalAttestationVerified:historical?.every(x=>x.attestationVerified)===true,
 // Trace agreement alone is not independent execution proof.
 transactionPrestateVerified:false,
 tokenIdentityVerified:tokenIdentities?.every(x=>x.identityVerified)===true,intentAuthenticated:authorizationEvidence?.inspectionOnly===true,exactDeliveryVerified:deliveryTransactions!==null&&tokenIdentities?.every(x=>x.identityVerified)===true
 });
 // Recheck canonical anchors after all asynchronous evidence collection.
 const anchors=await Promise.all([
 ...sources.map(client=>client.getBlock({blockNumber:evidence.source.blockNumber})),
 ...destinations.map(client=>client.getBlock({blockNumber:identityBlock}))
 ]);
 if(!anchors[0].hash||anchors[0].hash!==tx.blockHash||anchors[1].hash!==tx.blockHash||anchors[2].hash!==identities[0].blockHash||anchors[3].hash!==identities[1].blockHash)throw Error('Recovery canonical anchors changed during inspection');
 const current=journal.list().find(r=>r.id===id);
 if(window.localStorage.getItem('circle-mainnet-intent:'+id)!==raw||JSON.stringify(current)!==JSON.stringify(record))throw Error('Recovery intent or journal changed during inspection');
 if(evidence.status==='unused-finalized-nonce'&&!record.destinationTx&&evidence.source.finalityVerified){
  const transmitter=documentedMainnetContracts(route.destination).messageTransmitter;
  const data=encodeFunctionData({abi:parseAbi(['function receiveMessage(bytes,bytes) returns (bool)']),args:[input.message,input.attestation]});
  const mintCandidate=validateRecoveryMint({from:review.wallet,to:transmitter,data},{wallet:review.wallet,transmitter,message:input.message,attestation:input.attestation});
  return {...evidence,missingSettlementEvidence,historicalTraceStatus,historicalTraceCorroborated,historicalAttestation:historical,sourceTransmitterIdentity:sourceIdentities?.[0]??null,transmitterIdentity:identities[0],mintCandidate};
 }
 return {...evidence,missingSettlementEvidence,historicalTraceStatus,historicalTraceCorroborated,historicalAttestation:historical,sourceTransmitterIdentity:sourceIdentities?.[0]??null,transmitterIdentity:identities[0]};
 });
}
// Read-only candidate evidence. Local storage is not authenticated; audited contract
// fingerprints and independent receipt fixtures are required before journal advancement.
