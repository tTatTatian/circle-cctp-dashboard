import {createPublicClient,http,getAddress,parseAbiItem,type Hex,type PublicClient} from 'viem';
import {baseSepolia} from 'viem/chains';
import {TransferJournal,type JournalStorage} from './journal';
import {withRecoveryLock} from './recoveryLock';
import {validateStablecoinAmount} from './bridgeKit';
import {bindDirectUsdcCalldata,bindDirectUsdcIntent,type DirectUsdcExpected} from './usdcV2Intent';
import {TESTNET_MESSENGER,TESTNET_TRANSMITTER,TESTNET_USDC} from './testnetSubmissionBoundary';
import {inspectSourceMessage} from './sourceReceipt';
import {lookupTestnetAttestation} from './attestation';

const reservationKey=(id:string)=>'circle-testnet-burn-reservation:'+id;
const cursorKey=(id:string)=>'circle-testnet-burn-scan:'+id;
const hash=(v:unknown):v is Hex=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
const equal=(a:unknown,b:string)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
const validBlock=(v:unknown):v is string=>typeof v==='string'&&/^\d{1,12}$/.test(v);
type BurnTx={from:string;to:string|null;input:Hex};
export type Reservation={version:1;wallet:string;target:string;data:Hex;nonce:number;anchor:string;anchorHash:Hex;intent:string};
function expectedIntent(raw:string):DirectUsdcExpected{
 const intent=JSON.parse(raw);
 if(intent?.asset!=='USDC'||intent.source!==6||intent.destination!==0||!['FAST','SLOW'].includes(intent.speed)||getAddress(intent.wallet)!==getAddress(intent.recipient))throw Error('Unsupported saved testnet intent');
 return {wallet:getAddress(intent.wallet),recipient:getAddress(intent.recipient),amount:validateStablecoinAmount(intent.amount),sourceDomain:6,destinationDomain:0,burnToken:TESTNET_USDC,sourceMessenger:TESTNET_MESSENGER,destinationMessenger:TESTNET_MESSENGER,speed:intent.speed};
}
export function readBurnReservation(storage:JournalStorage,id:string){
 const raw=storage.getItem(reservationKey(id)),intent=storage.getItem('circle-testnet-intent:'+id);
 if(raw===null)return null;
 const r=JSON.parse(raw) as Reservation;
 if(!intent||r.version!==1||r.intent!==intent||!validBlock(r.anchor)||!hash(r.anchorHash)||!Number.isSafeInteger(r.nonce)||r.nonce<0)throw Error('Invalid or changed source reservation');
 const expected=expectedIntent(intent);
 bindDirectUsdcCalldata({from:r.wallet,to:r.target,input:r.data},expected);
 return {r,expected,raw};
}
export function hasBurnReservation(storage:JournalStorage,id:string){return storage.getItem(reservationKey(id))!==null;}
const sourceClient=()=>createPublicClient({chain:baseSepolia,transport:http('https://base-sepolia-rpc.publicnode.com',{timeout:10000,retryCount:0})});
const peerClient=()=>createPublicClient({chain:baseSepolia,transport:http('https://sepolia.base.org',{timeout:10000,retryCount:0})});
// Called before forwarding the raw burn. A reservation is NOT proof that a burn happened.
export async function reserveBurnRequest(storage:JournalStorage,id:string,tx:BurnTx,requestedNonce:unknown){
 const intent=storage.getItem('circle-testnet-intent:'+id),record=new TransferJournal(storage).list().find(x=>x.id===id);
 if(!intent||record?.state!=='submitted'||record.sourceTx||record.destinationTx||hasBurnReservation(storage,id))throw Error('No unused submitted burn reservation');
 const expected=expectedIntent(intent);
 bindDirectUsdcCalldata(tx,expected);
 const source=sourceClient();
 if(await source.getChainId()!==84532)throw Error('Source RPC identity mismatch');
 const [anchor,pending,latest]=await Promise.all([source.getBlock({blockTag:'finalized'}),source.getTransactionCount({address:getAddress(tx.from),blockTag:'pending'}),source.getTransactionCount({address:getAddress(tx.from),blockTag:'latest'})]);
 if(anchor.number===null||!hash(anchor.hash)||!Number.isSafeInteger(pending)||pending<latest||latest<0||requestedNonce!==undefined&&(typeof requestedNonce!=='string'||!/^0x[0-9a-f]+$/i.test(requestedNonce)||BigInt(requestedNonce)!==BigInt(pending)))throw Error('Source nonce or finalized anchor unavailable');
 const reservation:Reservation={version:1,wallet:getAddress(tx.from),target:getAddress(tx.to!),data:tx.input,nonce:pending,anchor:anchor.number.toString(),anchorHash:anchor.hash,intent};
 if(storage.getItem('circle-testnet-intent:'+id)!==intent||hasBurnReservation(storage,id))throw Error('Source reservation changed');
 storage.setItem(reservationKey(id),JSON.stringify(reservation));
}
type CandidateTx=BurnTx&{hash:Hex;nonce:number;value:bigint;blockNumber:bigint|null;blockHash:Hex|null};
export function matchReservedBurn(r:Reservation,tx:CandidateTx){
 return tx.nonce===r.nonce&&equal(tx.from,r.wallet)&&equal(tx.to,r.target)&&equal(tx.input,r.data)&&tx.value===0n&&tx.blockNumber!==null&&tx.blockNumber>BigInt(r.anchor)&&hash(tx.blockHash)&&hash(tx.hash);
}
type ScanBlock={number:bigint;hash:Hex};
type ScanReader={block:(n:bigint)=>Promise<ScanBlock>;logs:(from:bigint,to:bigint)=>Promise<readonly {transactionHash:Hex}[]>;tx:(hash:Hex)=>Promise<CandidateTx>};
// Finalized scans only. Empty ranges are checkpointed against their block hash. Missing
// evidence never unlocks the journal. A candidate is not recorded without independent proof.
export async function scanReservedBurn(storage:JournalStorage,id:string,r:Reservation,identity:string,finalized:bigint,reader:ScanReader){
 const anchor=BigInt(r.anchor);
 if(finalized<anchor||!equal((await reader.block(anchor)).hash,r.anchorHash))throw Error('Source anchor unavailable or changed');
 let start=anchor+1n;
 try{const c=JSON.parse(storage.getItem(cursorKey(id))??'null');if(c?.identity===identity&&validBlock(c.block)&&BigInt(c.block)>=anchor&&BigInt(c.block)<=finalized&&hash(c.hash)&&equal((await reader.block(BigInt(c.block))).hash,c.hash))start=BigInt(c.block)+1n;}catch{/* Rescan from anchor. */}
 for(let i=0;i<4&&start<=finalized;i++){
  const end=start+999n<finalized?start+999n:finalized;
  const logs=await reader.logs(start,end);
  if(logs.length>30||logs.some(l=>!hash(l.transactionHash)))throw Error('Unexpected or excessive source logs');
  const candidates:Hex[]=[];
  for(const candidate of new Set(logs.map(l=>l.transactionHash.toLowerCase() as Hex))){
   const tx=await reader.tx(candidate);
   if(!equal(tx.hash,candidate)||tx.blockNumber===null||tx.blockNumber<start||tx.blockNumber>end)throw Error('Source log and transaction disagree');
   if(matchReservedBurn(r,tx))candidates.push(candidate);
  }
  if(candidates.length>1)throw Error('Ambiguous original burn');
  if(candidates.length===1)return {candidate:candidates[0],nextBlock:start};
  const b=await reader.block(end);
  if(b.number!==end||!hash(b.hash))throw Error('Invalid scan checkpoint');
  storage.setItem(cursorKey(id),JSON.stringify({identity,block:end.toString(),hash:b.hash}));
  start=end+1n;
 }
 return {candidate:undefined,nextBlock:start};
}
const deposited=parseAbiItem('event DepositForBurn(address indexed burnToken,uint256 amount,address indexed depositor,bytes32 mintRecipient,uint32 destinationDomain,bytes32 destinationTokenMessenger,bytes32 destinationCaller,uint256 maxFee,uint32 indexed minFinalityThreshold,bytes hookData)');
export async function verifyReservedBurnPeer(client:PublicClient,r:Reservation,expected:DirectUsdcExpected,candidate:Hex,message:Hex){
 if(await client.getChainId()!==84532)throw Error('Source RPC chain mismatch');
 const [tx,receipt,anchor,finalized]=await Promise.all([client.getTransaction({hash:candidate}),client.getTransactionReceipt({hash:candidate}),client.getBlock({blockNumber:BigInt(r.anchor)}),client.getBlock({blockTag:'finalized'})]);
 if(!equal(anchor.hash,r.anchorHash)||!matchReservedBurn(r,tx)||!equal(tx.hash,candidate)||!equal(receipt.transactionHash,candidate)||receipt.status!=='success'||tx.blockNumber!==receipt.blockNumber||tx.blockHash!==receipt.blockHash||receipt.blockNumber>finalized.number||(await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw Error('Original finalized source transaction not established');
 bindDirectUsdcIntent(tx,message,expected);
 const evidence=await inspectSourceMessage(client,{chainId:84532,hash:candidate,transmitter:TESTNET_TRANSMITTER,attestedMessage:message});
 if(evidence.blockNumber!==receipt.blockNumber)throw Error('Source observations changed');
 return {blockHash:receipt.blockHash,blockNumber:receipt.blockNumber,logIndex:evidence.logIndex};
}
export async function recoverReservedTestnetBurn(id:string,knownHash?:string){
 return withRecoveryLock(async()=>{
  const storage=window.localStorage,journal=new TransferJournal(storage);
  const record=journal.outstanding().find(x=>x.id===id);
  if(!record||!['submitted','recovery-required'].includes(record.state)||record.sourceTx||record.destinationTx)throw Error('No hashless submitted transfer');
  const saved=readBurnReservation(storage,id);
  if(!saved)throw Error('No pre-broadcast reservation; preserve this older record for manual inspection');
  const {r,expected,raw}=saved;
  const source=sourceClient(),peer=peerClient();
  if(await source.getChainId()!==84532||await peer.getChainId()!==84532)throw Error('Source RPC identity mismatch');
  let candidate:Hex|undefined;
  if(knownHash!==undefined){if(!hash(knownHash))throw Error('Enter a valid Base Sepolia transaction hash');candidate=knownHash;}
  else{
   const finalized=await source.getBlock({blockTag:'finalized'});
   const scanned=await scanReservedBurn(storage,id,r,raw,finalized.number,{
    block:async n=>{const b=await source.getBlock({blockNumber:n});return {number:b.number,hash:b.hash};},
    logs:(fromBlock,toBlock)=>source.getLogs({address:TESTNET_MESSENGER,event:deposited,args:{burnToken:TESTNET_USDC,depositor:getAddress(r.wallet),minFinalityThreshold:expected.speed==='FAST'?1000:2000},fromBlock,toBlock,strict:true}),
    tx:h=>source.getTransaction({hash:h})
   });
   candidate=scanned.candidate;
   if(!candidate)return 'Original burn not found yet — finalized scan next block '+scanned.nextBlock+'; no replacement permitted';
  }
  const data=await lookupTestnetAttestation(6,candidate,AbortSignal.timeout(15000)) as {messages:{status:string;message:Hex;attestation:Hex}[]};
  if(data.messages.length!==1||data.messages[0].status!=='complete'||!/^0x(?:[0-9a-fA-F]{2})+$/.test(data.messages[0].attestation))return 'Candidate source hash found — awaiting unique Circle attestation';
  const [a,b]=await Promise.all([verifyReservedBurnPeer(source,r,expected,candidate,data.messages[0].message),verifyReservedBurnPeer(peer,r,expected,candidate,data.messages[0].message)]);
  if(a.blockHash!==b.blockHash||a.blockNumber!==b.blockNumber||a.logIndex!==b.logIndex)throw Error('Independent source observations disagree');
  const current=journal.list().find(x=>x.id===id);
  if(JSON.stringify(current)!==JSON.stringify(record)||readBurnReservation(storage,id)?.raw!==raw)throw Error('Recovery record changed during inspection');
  journal.recordHash(id,'sourceTx',candidate);
  return 'Original burn recovered — '+candidate+'; continue destination inspection';
 });
}

// A known raw hash does not depend on the predicted pending nonce; wallets may
// select a different nonce. The exact calldata and persisted review still bind it.
export function bindReservedSourceIfPresent(storage:JournalStorage,id:string,tx:BurnTx,message:Hex){
 const saved=readBurnReservation(storage,id);
 if(!saved)return;
 if(!equal(tx.from,saved.r.wallet)||!equal(tx.to,saved.r.target)||!equal(tx.input,saved.r.data))throw Error('Source transaction disagrees with pre-broadcast reservation');
 bindDirectUsdcIntent(tx,message,saved.expected);
}
