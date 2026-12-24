import {decodeFunctionData,encodeFunctionData,getAddress,keccak256,parseAbi,type Hex,type PublicClient} from 'viem';
import {documentedUsdcNetwork} from './usdcEvmNetworks';
import {directBurnAbi,bindDirectUsdcIntent,type DirectUsdcExpected} from './usdcV2Intent';
import {inspectSourceMessage} from './sourceReceipt';
import {inspectDestinationBinding} from './destinationBinding';
import {inspectDestinationMint} from './destinationReceipt';
import {verifyCctpxDestinationTransmitter} from './cctpxContractIdentity';
import {verifyProxy} from './proxyVerification';
import {verifyAttesterSignatures} from './attesterVerification';
const receiveAbi=parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']);
const configAbi=parseAbi(['function signatureThreshold() view returns (uint256)','function getNumEnabledAttesters() view returns (uint256)','function getEnabledAttester(uint256) view returns (address)','function isEnabledAttester(address) view returns (bool)','function usedNonces(bytes32) view returns (uint256)']);
const hash=(v:unknown):v is Hex=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const eq=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
// Observed 2026-12-24 at finalized heights on both independent RPC peers.
// Candidate observation, not an independently compiled messenger identity.
const messengerCandidate={implementation:'0x555E272506C06e7E559d57418563742AFE363ec8',proxyHash:'0xd2c8d48075d832fb7d07f6db5545a1bee37fdf886325c441a8dd1cef4c9dae99',implementationHash:'0x6c864e374854e06fd5d42b3e9de53ef9ad4d863b83a8c5dd1cf6e2a67fd2b535'} as const;
export function directUsdcFixtureIntent(tx:{from:string;to:string|null;input:Hex;value:bigint},source:number,destination:number,speed:'FAST'|'SLOW'):DirectUsdcExpected{
 if(![0,6].includes(source)||![0,6].includes(destination)||source===destination||tx.value!==0n)throw Error('Unsupported fixture route or value');
 const src=documentedUsdcNetwork(source),dst=documentedUsdcNetwork(destination);
 if(!tx.to||!eq(tx.to,src.tokenMessenger)||!/^0x[0-9a-f]{456}$/i.test(tx.input))throw Error('Not direct messenger calldata');
 const {args}=decodeFunctionData({abi:directBurnAbi,data:tx.input});
 const [amount,domain,recipient,token,caller,maxFee,threshold]=args;
 if(!/^0x0{24}[0-9a-f]{40}$/i.test(recipient)||BigInt(recipient)===0n||amount<=0n||domain!==destination||!eq(token,src.token)||BigInt(caller)!==0n||maxFee>=amount||threshold!==(speed==='FAST'?1000:2000)||!eq(encodeFunctionData({abi:directBurnAbi,args}),tx.input))throw Error('Nonmatching direct fixture calldata');
 return {sourceDomain:source,destinationDomain:destination,wallet:getAddress(tx.from),recipient:getAddress('0x'+recipient.slice(-40)),amount,burnToken:src.token,sourceMessenger:src.tokenMessenger,destinationMessenger:dst.tokenMessenger,speed};
}
export async function inspectDirectUsdcFixtureSource(peer:PublicClient,input:{source:number;destination:number;speed:'SLOW'|'FAST';sourceHash:Hex;message:Hex}){
 const src=documentedUsdcNetwork(input.source);
 if(await peer.getChainId()!==src.chainId||!hash(input.sourceHash))throw Error('Wrong source RPC or hash');
 const [tx,receipt]=await Promise.all([peer.getTransaction({hash:input.sourceHash}),peer.getTransactionReceipt({hash:input.sourceHash})]);
 if(!eq(tx.hash,input.sourceHash)||!eq(receipt.transactionHash,input.sourceHash)||receipt.status!=='success'||tx.blockNumber!==receipt.blockNumber||tx.blockHash!==receipt.blockHash)throw Error('Source transaction/receipt mismatch');
 const expected=directUsdcFixtureIntent(tx,input.source,input.destination,input.speed);
 const bound=bindDirectUsdcIntent(tx,input.message,expected);
 const [source,transmitter,messenger]=await Promise.all([inspectSourceMessage(peer,{chainId:src.chainId,hash:input.sourceHash,transmitter:src.messageTransmitter,attestedMessage:input.message}),verifyCctpxDestinationTransmitter(peer,input.source,receipt.blockNumber),verifyProxy(peer,src.chainId,src.tokenMessenger,messengerCandidate,receipt.blockNumber)]);
 if(source.blockNumber!==receipt.blockNumber||transmitter.blockHash!==receipt.blockHash||messenger.blockHash!==receipt.blockHash)throw Error('Source block identity mismatch');
 if(bound.feeExecuted>=expected.amount)throw Error('Invalid net amount');
 return {expected,nonce:bound.nonce,feeExecuted:bound.feeExecuted,netAmount:expected.amount-bound.feeExecuted,blockHash:receipt.blockHash,blockNumber:receipt.blockNumber,logIndex:source.logIndex,calldataHash:keccak256(tx.input)};
}
export async function inspectDirectUsdcFixtureDestination(peer:PublicClient,input:{sourceEvidence:Awaited<ReturnType<typeof inspectDirectUsdcFixtureSource>>;destinationHash:Hex;message:Hex;attestation:Hex}){
 const {sourceEvidence:s}=input,dst=documentedUsdcNetwork(s.expected.destinationDomain);
 if(await peer.getChainId()!==dst.chainId||!hash(input.destinationHash))throw Error('Wrong destination RPC or hash');
 const [tx,receipt]=await Promise.all([peer.getTransaction({hash:input.destinationHash}),peer.getTransactionReceipt({hash:input.destinationHash})]);
 if(!eq(tx.hash,input.destinationHash))throw Error('Destination transaction hash mismatch');
 if(!eq(receipt.transactionHash,input.destinationHash))throw Error('Destination receipt hash mismatch');
 if(!tx.to||!eq(tx.to,dst.messageTransmitter))throw Error('Destination transaction target is not the direct message transmitter');
 if(tx.value!==0n)throw Error('Destination transaction has nonzero native value');
 if(tx.blockNumber!==receipt.blockNumber)throw Error('Destination transaction/receipt block number mismatch');
 if(tx.blockHash!==receipt.blockHash)throw Error('Destination transaction/receipt block hash mismatch');
 if(receipt.blockNumber===0n)throw Error('Destination receipt has zero block number');
 if(!eq(encodeFunctionData({abi:receiveAbi,args:[input.message,input.attestation]}),tx.input))throw Error('Destination direct receiveMessage calldata mismatch');
 const [binding,mint,identity,messenger]=await Promise.all([inspectDestinationBinding(peer,{chainId:dst.chainId,hash:input.destinationHash,transmitter:dst.messageTransmitter,message:input.message}),inspectDestinationMint(peer,{chainId:dst.chainId,hash:input.destinationHash,token:dst.token,recipient:getAddress(s.expected.recipient),netAmount:s.netAmount}),verifyCctpxDestinationTransmitter(peer,dst.domain,receipt.blockNumber),verifyProxy(peer,dst.chainId,dst.tokenMessenger,messengerCandidate,receipt.blockNumber)]);
 if(binding.blockNumber!==receipt.blockNumber||mint.blockNumber!==receipt.blockNumber||identity.blockHash!==receipt.blockHash||messenger.blockHash!==receipt.blockHash)throw Error('Destination block identity mismatch');
 const read={address:dst.messageTransmitter,abi:configAbi,blockNumber:receipt.blockNumber} as const;
 const [threshold,count,used,before]=await Promise.all([peer.readContract({...read,functionName:'signatureThreshold'}),peer.readContract({...read,functionName:'getNumEnabledAttesters'}),peer.readContract({...read,functionName:'usedNonces',args:[s.nonce as Hex]}),peer.readContract({...read,blockNumber:receipt.blockNumber-1n,functionName:'usedNonces',args:[s.nonce as Hex]})]);
 if(threshold<1n||threshold>count||count>32n||used!==1n||before!==0n)throw Error('Historical nonce or attester state mismatch');
 const enabled=await Promise.all(Array.from({length:Number(count)},(_,i)=>peer.readContract({...read,functionName:'getEnabledAttester',args:[BigInt(i)]})));
 const signatures=await verifyAttesterSignatures(input.message,input.attestation,enabled,Number(threshold));
 for(const signer of signatures){
  if(!await peer.readContract({...read,functionName:'isEnabledAttester',args:[signer]})||!await peer.readContract({...read,blockNumber:receipt.blockNumber-1n,functionName:'isEnabledAttester',args:[signer]}))throw Error('Historical signer membership mismatch');
 }
 if(await peer.readContract({...read,blockNumber:receipt.blockNumber-1n,functionName:'signatureThreshold'})!==threshold||(await peer.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw Error('Historical configuration or canonical block changed');
 return {blockHash:receipt.blockHash,blockNumber:receipt.blockNumber,nonce:s.nonce,receivedLogIndex:binding.logIndex,mintLogIndex:mint.logIndex,signatures,netAmount:s.netAmount,calldataHash:keccak256(tx.input),authorization:false as const};
}
export function agreeFixtureObservations<T>(a:T,b:T){
 const json=(x:T)=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v);
 if(json(a)!==json(b))throw Error('Independent historical observations disagree');
 return a;
}
// Historical fixture evidence is not execution or settlement authorization:
// observed messenger provenance, token implementation identity and exact
// transaction-index attester prestate require independent certification.

// A provider's explicit lack of archive access is absence of evidence, not a
// contradictory observation. Generic invalid parameters still fail closed.
export function isFixtureRpcUnavailable(reason:string,details:string){
 return /timeout|timed out|rate limit|\b429\b|\b503\b|fetch failed|network error|missing trie node|historical state (?:unavailable|not available)|pruned|archive (?:node|state) required/i.test(reason+' '+details)||
  (reason==='Invalid parameters were provided to the RPC method.'&&/^Archive requests require a personal token\. Get one at: https:\/\/www\.allnodes\.com\/publicnode\/?$/i.test(details.trim()));
}

// Search finalized block timestamps rather than assuming a chain's block
// production rate. Doubling brackets older timestamps, then lower-bound
// search finds the first matching block even with repeated timestamps.
export async function findFinalizedBlockAtOrAfter(head:bigint,target:bigint,readTimestamp:(block:bigint)=>Promise<bigint>){
 if(head<0n||target<0n||await readTimestamp(head)<target)throw Error('Destination finalized head predates source');
 let hi=head,lo=head,stride=500n,bracketed=false;
 for(let i=0;i<24;i++){
  lo=head>stride?head-stride:0n;
  if(await readTimestamp(lo)<target){bracketed=true;lo++;break;}
  hi=lo;
  if(lo===0n){bracketed=true;break;}
  stride*=2n;
 }
 if(!bracketed)throw Error('Destination timestamp bracket exceeded');
 for(let i=0;i<40&&lo<hi;i++){const mid=(lo+hi)/2n;if(await readTimestamp(mid)<target)lo=mid+1n;else hi=mid;}
 if(lo!==hi||await readTimestamp(lo)<target||(lo>0n&&await readTimestamp(lo-1n)>=target))throw Error('Destination timestamp search incomplete or noncanonical');
 return lo;
}
