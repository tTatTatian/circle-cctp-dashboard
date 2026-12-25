import {decodeFunctionData,getAddress,pad,keccak256,parseAbi,encodeFunctionData,decodeFunctionResult,decodeEventLog,formatUnits,toHex,type Address,type Hex,type EIP1193Provider,type PublicClient} from 'viem';
import {documentedUsdcNetwork} from './usdcEvmNetworks';
import {mainnetDirectBurnPlan,minimumFeeUnits} from './mainnetV2Preflight';
import {directBurnAbi,forwardBurnAbi,bindDirectUsdcCalldata,bindDirectUsdcIntent,type UsdcDelivery} from './usdcV2Intent';
import {inspectCanonicalSourceMessage} from './sourceReceipt';
import {discoverUsdcProtocolFees} from './usdcFeeDiscovery';
import {validateStablecoinAmount} from './bridgeKit';
import {withRecoveryLock} from './recoveryLock';
import {TransferJournal} from './journal';
import {independentRead,transportUnavailable} from './conventionalRpc';
import {inspectAttesters} from './attesterConfig';
import {verifyAttesterSignatures} from './attesterVerification';
import type {ExecutionRoute} from './executionCapabilities';
export type Speed='SLOW'|'FAST';
// Live forwarding fees and exact hook / intent checks: Actions 51800893778.
export const usdcForwardExecutionEnabled:boolean=true;
export type {UsdcDelivery};
export function conventionalUsdcRoute(route:ExecutionRoute){
 return route.asset==='USDC'&&route.protocol==='CCTP_V2'&&((route.source===6&&route.destination===0)||(route.source===0&&route.destination===6))&&(route.speed==='SLOW'||route.speed==='FAST');
}
export type ConventionalReview={source:number;destination:number;speed:Speed;wallet:Address;amount:string;maxFee:string;createdAt:number;delivery?:UsdcDelivery;protocolFee?:string;forwardFee?:string;};
export type ConventionalRecord=ConventionalReview&{id:string;phase:'approval'|'burn'|'mint'|'settled'|'cancelled';approvalHash?:Hex;sourceHash?:Hex;mintHash?:Hex;pending?:'approval'|'burn'|'mint';pendingNonce?:number;mintMessage?:Hex;mintAttestation?:Hex;};
const key='circle-conventional-usdc-v1';
const abi=parseAbi(['function decimals() view returns (uint8)','function paused() view returns (bool)','function balanceOf(address) view returns (uint256)','function allowance(address,address) view returns (uint256)','function approve(address,uint256) returns (bool)','event Transfer(address indexed from,address indexed to,uint256 value)']);
const messengerAbi=parseAbi(['function getMinFeeAmount(uint256) view returns (uint256)','function localMinter() view returns (address)','function localMessageTransmitter() view returns (address)','function messageBodyVersion() view returns (uint32)','function remoteTokenMessengers(uint32) view returns (bytes32)']);
const minterAbi=parseAbi(['function burnLimitsPerMessage(address) view returns (uint256)','function getLocalToken(uint32,bytes32) view returns (address)','function localTokenMessenger() view returns (address)','function paused() view returns (bool)']);
const receiveAbi=parseAbi(['function localDomain() view returns (uint32)','function version() view returns (uint32)','function paused() view returns (bool)','function receiveMessage(bytes,bytes) returns (bool)','function usedNonces(bytes32) view returns (uint256)']);
const zero='0x0000000000000000000000000000000000000000';
const eq=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
const isHash=(v:unknown):v is Hex=>typeof v==='string'&&/^0x[0-9a-f]{64}$/i.test(v);
export function conventionalRecoveryRoute(source:number,destination:number){return source!==destination&&[0,1,2,3,6,7].includes(source)&&[0,1,2,3,6,7].includes(destination);}
function assertReview(r:ConventionalReview,recovery=false){
 if(!conventionalUsdcRoute({...r,asset:'USDC',protocol:'CCTP_V2'})&&!(recovery&&conventionalRecoveryRoute(r.source,r.destination)&&['FAST','SLOW'].includes(r.speed)))throw Error('Unsupported conventional CCTP route');
 if(r.delivery!==undefined&&!['manual','forward'].includes(r.delivery))throw Error('Invalid USDC delivery mode');
 const amount=validateStablecoinAmount(r.amount), wallet=getAddress(r.wallet);
 if(wallet===zero||!/^\d+$/.test(r.maxFee)||BigInt(r.maxFee)>=amount)throw Error('Invalid transfer intent');
 return {amount,wallet,maxFee:BigInt(r.maxFee)};
}
const min=(xs:bigint[])=>xs.reduce((a,b)=>a<b?a:b);
export function requireAgreement<T>(xs:T[]):T{
 if(xs.length!==2||JSON.stringify(xs[0],(_,v)=>typeof v==='bigint'?v.toString():v)!==JSON.stringify(xs[1],(_,v)=>typeof v==='bigint'?v.toString():v))throw Error('Independent RPC observations disagree');
 return xs[0];
}
async function inspectEndpoint(c:PublicClient,domain:number,remoteDomain:number,wallet:Address,units?:bigint){
 const n=documentedUsdcNetwork(domain),remote=documentedUsdcNetwork(remoteDomain);
 const slot='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
 // Start independent contract/code and proxy-slot reads in the same RPC batch wave.
 const proxyReads=Promise.all([n.tokenMessenger,n.messageTransmitter].map(async address=>{
  const raw=await c.getStorageAt({address,slot});
  if(!raw||!/^0x0{24}[0-9a-f]{40}$/i.test(raw)||BigInt(raw)===0n)throw Error('Circle proxy implementation unavailable');
  const implementation=getAddress('0x'+raw.slice(-40)),code=await c.getBytecode({address:implementation});
  if(!code||code==='0x')throw Error('Circle implementation code unavailable');
  return {implementation,codeHash:keccak256(code)};
 }));
 const [tokenCode,messengerCode,transmitterCode,minterCode,localDomain,remoteMessenger,localToken,minter,transmitter,decimals,tokenPaused,minterPaused,transmitterPaused,balance,gas,limit,version,bodyVersion,localMessenger,implementations,onchainFee]=await Promise.all([
 c.getBytecode({address:n.token}),c.getBytecode({address:n.tokenMessenger}),c.getBytecode({address:n.messageTransmitter}),c.getBytecode({address:n.tokenMinter}),
 c.readContract({address:n.messageTransmitter,abi:receiveAbi,functionName:'localDomain'}),
 c.readContract({address:n.tokenMessenger,abi:messengerAbi,functionName:'remoteTokenMessengers',args:[remoteDomain]}),
 c.readContract({address:n.tokenMinter,abi:minterAbi,functionName:'getLocalToken',args:[remoteDomain,pad(remote.token,{size:32})]}),
 c.readContract({address:n.tokenMessenger,abi:messengerAbi,functionName:'localMinter'}),
 c.readContract({address:n.tokenMessenger,abi:messengerAbi,functionName:'localMessageTransmitter'}),
 c.readContract({address:n.token,abi,functionName:'decimals'}),
 c.readContract({address:n.token,abi,functionName:'paused'}),
 c.readContract({address:n.tokenMinter,abi:minterAbi,functionName:'paused'}),
 c.readContract({address:n.messageTransmitter,abi:receiveAbi,functionName:'paused'}),
 c.readContract({address:n.token,abi,functionName:'balanceOf',args:[wallet]}),
 c.getBalance({address:wallet}),
 c.readContract({address:n.tokenMinter,abi:minterAbi,functionName:'burnLimitsPerMessage',args:[n.token]}),
 c.readContract({address:n.messageTransmitter,abi:receiveAbi,functionName:'version'}),
 c.readContract({address:n.tokenMessenger,abi:messengerAbi,functionName:'messageBodyVersion'}),
 c.readContract({address:n.tokenMinter,abi:minterAbi,functionName:'localTokenMessenger'}),
 proxyReads,
 units===undefined?Promise.resolve(null):c.readContract({address:n.tokenMessenger,abi:messengerAbi,functionName:'getMinFeeAmount',args:[units]}).catch(e=>{if(transportUnavailable(e))throw e;return null;})
 ] as const);
 if([tokenCode,messengerCode,transmitterCode,minterCode].some(x=>!x||x==='0x')||localDomain!==domain||version!==1||bodyVersion!==1||!eq(localMessenger,n.tokenMessenger)||!eq(remoteMessenger,pad(remote.tokenMessenger,{size:32}))||!eq(localToken,n.token)||!eq(minter,n.tokenMinter)||!eq(transmitter,n.messageTransmitter)||decimals!==6||tokenPaused||minterPaused||transmitterPaused)throw Error('Circle endpoint identity, domain or pause verification failed');
 return {balance,gas,limit,onchainFee,fingerprints:{codes:[tokenCode!,messengerCode!,transmitterCode!,minterCode!].map(code=>keccak256(code)),implementations}};

}
export function conventionalRecords(storage:Pick<Storage,'getItem'>=localStorage):ConventionalRecord[]{
 const raw=storage.getItem(key);if(!raw)return [];
 const data=JSON.parse(raw);if(!Array.isArray(data))throw Error('Invalid conventional history');
 for(const r of data){
  assertReview(r,isHash(r.sourceHash)&&['mint','settled','cancelled'].includes(r.phase)&&(!r.pending||r.pending==='mint'));
  if(typeof r.id!=='string'||!['approval','burn','mint','settled','cancelled'].includes(r.phase)||r.pending!==undefined&&!['approval','burn','mint'].includes(r.pending)||[r.approvalHash,r.sourceHash,r.mintHash].some(h=>h!==undefined&&!isHash(h)))throw Error('Invalid conventional history');
 }
 if(data.filter(r=>!['settled','cancelled'].includes(r.phase)&&(!r.sourceHash||r.pending)).length>1||new Set(data.map(r=>r.id)).size!==data.length||data.some(r=>r.pending!==undefined&&!Number.isSafeInteger(r.pendingNonce)||r.sourceHash&&r.phase==='approval'||r.mintHash&&!r.sourceHash||r.phase==='settled'&&(!r.sourceHash||!r.mintHash)||r.phase==='cancelled'&&r.pending))throw Error('Inconsistent conventional journal');
 const hashes=data.flatMap(r=>[r.approvalHash,r.sourceHash,r.mintHash].filter(Boolean).map((h:string)=>h.toLowerCase()));
 if(new Set(hashes).size!==hashes.length)throw Error('Duplicate transaction hash in conventional history');
 return data;
}
function save(r:ConventionalRecord){
 const rows=conventionalRecords();
 localStorage.setItem(key,JSON.stringify([...rows.filter(x=>x.id!==r.id),r]));
}
function active(){return conventionalRecords().filter(r=>!['settled','cancelled'].includes(r.phase));}
export async function currentWallet(provider:EIP1193Provider,connect=false){
 const accounts=await provider.request({method:connect?'eth_requestAccounts':'eth_accounts'});
 if(!accounts[0])throw Error('Connect wallet first');return getAddress(accounts[0]);
}
async function walletOn(provider:EIP1193Provider,wallet:Address,domain:number){
 const chain=documentedUsdcNetwork(domain).chainId;
 if(await currentWallet(provider)!==wallet)throw Error('Connected wallet changed');
 if(Number(await provider.request({method:'eth_chainId'}))!==chain)await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:toHex(chain)}]});
 if(await currentWallet(provider)!==wallet||Number(await provider.request({method:'eth_chainId'}))!==chain)throw Error('Wallet or network changed');
}
async function fastAllowance(){
 const res=await fetch('https://iris-api.circle.com/v2/fastBurn/USDC/allowance',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error('Fast allowance unavailable');
 const {allowance}=await res.json();
 if(typeof allowance!=='number'||!Number.isFinite(allowance)||allowance<0||allowance>Number.MAX_SAFE_INTEGER/1e6)throw Error('Invalid Fast allowance');
 return BigInt(Math.floor(allowance*1e6));
}
export async function quoteConventional(source:number,destination:number,speed:Speed,wallet:Address,amount:string,delivery:UsdcDelivery='manual'):Promise<ConventionalReview>{
 const draft={source,destination,speed,wallet,amount,delivery,maxFee:'0',createdAt:Date.now()};
 const {amount:units}=assertReview(draft);
 const [sourceReads,destinationReads,feeInfo,allowance]=await Promise.all([
 independentRead(source,'source route / balance',c=>inspectEndpoint(c,source,destination,wallet,units)),
 independentRead(destination,'destination route / gas',c=>inspectEndpoint(c,destination,source,wallet)),
 discoverUsdcProtocolFees(source,destination,delivery==='forward'),
 speed==='FAST'?fastAllowance():Promise.resolve(null)
 ]);
 requireAgreement(sourceReads.map(r=>r.fingerprints));requireAgreement(destinationReads.map(r=>r.fingerprints));
 if(units>min(sourceReads.map(x=>x.balance))||units>min(sourceReads.map(x=>x.limit)))throw Error('Amount exceeds wallet balance or Circle per-message burn limit');
 if(sourceReads.some(x=>x.gas===0n)||delivery==='manual'&&destinationReads.some(x=>x.gas===0n))throw Error(delivery==='manual'?'Native ETH required on both chains for wallet gas':'Native ETH required on source chain for wallet gas');
 const fee=speed==='FAST'?feeInfo.fast:feeInfo.standard;
 if('unavailable' in fee)throw Error(fee.unavailable);
 let maxFee=minimumFeeUnits(units,fee.minimumFeeBps);
 const minimums=sourceReads.map(r=>r.onchainFee);
 if(minimums.some(x=>x===null)&&minimums.some(x=>x!==null))throw Error('Independent minimum fee reads disagree');
 for(const value of minimums)if(value!==null&&value>maxFee)maxFee=value;
 if(allowance!==null&&units>allowance)throw Error('Circle Fast allowance insufficient; choose Standard or wait');
 const protocolFee=maxFee,forwardFee=delivery==='forward'?BigInt(fee.forwardFeeUnits??(()=>{throw Error('Missing forwarding fee')})()):0n;
 maxFee+=forwardFee;
 if(maxFee>=units)throw Error('Fee exceeds amount');
 return {...draft,protocolFee:protocolFee.toString(),forwardFee:forwardFee.toString(),maxFee:maxFee.toString(),createdAt:Date.now()};
}
// Same full route checks as review, but with no wallet and no funding movement.
export async function probeRecoveryRoute(source:number,destination:number){
 if(!conventionalRecoveryRoute(source,destination))throw Error('Unsupported recovery route');
 const [src,dst]=await Promise.all([
 independentRead(source,'recovery source identity',c=>inspectEndpoint(c,source,destination,zero)),
 independentRead(destination,'recovery destination identity',c=>inspectEndpoint(c,destination,source,zero))
 ]);
 requireAgreement(src.map(r=>r.fingerprints));requireAgreement(dst.map(r=>r.fingerprints));
 return {source,destination,status:'Independent contract identity checks passed',executionAuthorized:false};
}
export async function probeConventionalRoute(source:number,destination:number){
 if(!conventionalUsdcRoute({asset:'USDC',protocol:'CCTP_V2',source,destination,speed:'SLOW'}))throw Error('Unsupported route');
 const start=Date.now();
 const [src,dst,fees,allowance]=await Promise.all([
 independentRead(source,'source route',c=>inspectEndpoint(c,source,destination,zero,1000000n)),
 independentRead(destination,'destination route',c=>inspectEndpoint(c,destination,source,zero)),
 discoverUsdcProtocolFees(source,destination),fastAllowance()
 ]);
 requireAgreement(src.map(r=>r.fingerprints));requireAgreement(dst.map(r=>r.fingerprints));
 if('unavailable' in fees.standard||'unavailable' in fees.fast)throw Error('Circle fee quote unavailable');
 const minimums=src.map(r=>r.onchainFee);
 if(minimums.some(x=>x===null)&&minimums.some(x=>x!==null))throw Error('Independent minimum fee reads disagree');
 return {status:'Two independent RPCs verified on each chain; no transaction authorized',source,destination,elapsedMs:Date.now()-start,standard:fees.standard,fast:fees.fast,fastAllowanceUnits:allowance.toString(),onchainFeeFloorUnits:minimums.map(v=>v===null?null:v.toString())};
}
export async function maxConventional(source:number,destination:number,speed:Speed,wallet:Address){
 if(!conventionalUsdcRoute({asset:'USDC',protocol:'CCTP_V2',source,destination,speed}))throw Error('Unsupported route');
 // Max is display-only. Full identity checks still run at every review/signing.
 const n=documentedUsdcNetwork(source);
 const [reads,allowance]=await Promise.all([
 independentRead(source,'available balance',async c=>{
  const [balance,limit,domain]=await Promise.all([c.readContract({address:n.token,abi,functionName:'balanceOf',args:[wallet]}),c.readContract({address:n.tokenMinter,abi:minterAbi,functionName:'burnLimitsPerMessage',args:[n.token]}),c.readContract({address:n.messageTransmitter,abi:receiveAbi,functionName:'localDomain'})]);
  if(domain!==source)throw Error('Source domain mismatch');return {balance,limit};
 }),
 speed==='FAST'?fastAllowance():Promise.resolve(null)
 ]);
 let max=min(reads.flatMap(r=>[r.balance,r.limit]));
 if(allowance!==null&&allowance<max)max=allowance;
 return formatUnits(max,6);
}
export function validateConventionalCalldata(r:ConventionalReview,kind:'approval'|'burn'|'mint',domain:number,to:Address,data:Hex,mint?:{message:Hex;attestation:Hex}){
 const {amount,wallet,maxFee}=assertReview(r,kind!=='approval'),src=documentedUsdcNetwork(r.source),dst=documentedUsdcNetwork(r.destination);
 if(kind==='approval'){
  if(domain!==r.source||!eq(to,src.token)||!eq(data,encodeFunctionData({abi,functionName:'approve',args:[src.tokenMessenger,amount]})))throw Error('Exact approval calldata mismatch');
 }else if(kind==='burn'){
  const {tx,expected}=mainnetDirectBurnPlan(r.source,r.destination,wallet,amount,r.speed,maxFee,r.delivery??'manual');
  if(domain!==r.source||!eq(to,src.tokenMessenger)||!eq(data,tx.input)||bindDirectUsdcCalldata({from:wallet,to,input:data},expected).maxFee!==maxFee)throw Error('Exact burn calldata mismatch');
 }else{
  if(!mint||domain!==r.destination||!eq(to,dst.messageTransmitter)||!eq(data,encodeFunctionData({abi:receiveAbi,functionName:'receiveMessage',args:[mint.message,mint.attestation]})))throw Error('Exact mint calldata mismatch');
 }
}
async function send(provider:EIP1193Provider,r:ConventionalRecord,kind:'approval'|'burn'|'mint',domain:number,to:Address,data:Hex,mint?:{message:Hex;attestation:Hex}){
 validateConventionalCalldata(r,kind,domain,to,data,mint);
 const {wallet}=assertReview(r,kind==='mint'&&isHash(r.sourceHash));
 await walletOn(provider,wallet,domain);
 const req={account:wallet,to,data,value:0n} as const;
 const observations=await independentRead(domain,'transaction simulation / nonce',async c=>{
  const [gas,fees,balance,sim,nonce,latest]=await Promise.all([c.estimateGas(req),c.estimateFeesPerGas(),c.getBalance({address:wallet}),c.call(req),c.getTransactionCount({address:wallet,blockTag:'pending'}),c.getTransactionCount({address:wallet,blockTag:'latest'})]);
  if(gas<=0n||fees.maxFeePerGas===undefined||fees.maxFeePerGas<=0n||balance<gas*fees.maxFeePerGas)throw Error('Insufficient estimated transaction gas');
  if(kind==='approval'&&(!sim.data||decodeFunctionResult({abi,functionName:'approve',data:sim.data})!==true)||kind==='mint'&&(!sim.data||decodeFunctionResult({abi:receiveAbi,functionName:'receiveMessage',data:sim.data})!==true))throw Error('Contract simulation rejected');
  if(nonce<latest||!Number.isSafeInteger(nonce))throw Error('Invalid account nonce');
  return {nonce,latest};
 });
 const {nonce}=requireAgreement(observations);
 await walletOn(provider,wallet,domain);
 validateConventionalCalldata(r,kind,domain,to,data,mint);
 r.pending=kind;r.pendingNonce=nonce;if(kind==='mint'&&mint){r.mintMessage=mint.message;r.mintAttestation=mint.attestation;}save(r);
 try{
 const hash=await provider.request({method:'eth_sendTransaction',params:[{from:wallet,to,data,value:'0x0',nonce:toHex(nonce),chainId:toHex(documentedUsdcNetwork(domain).chainId)}]});
 if(!isHash(hash))throw Error('Wallet returned no transaction hash; inspect wallet history');
 if(kind==='approval')r.approvalHash=hash;
 else if(kind==='burn'){r.sourceHash=hash;r.phase='mint';}
 else r.mintHash=hash;
 delete r.pending;delete r.pendingNonce;save(r);
 return hash;
 }catch(e){if(e&&typeof e==='object'&&'code' in e&&e.code===4001){delete r.pending;delete r.pendingNonce;save(r);}throw e;}
}
async function sourceStep(provider:EIP1193Provider,r:ConventionalRecord){
 const {amount,wallet,maxFee}=assertReview(r),src=documentedUsdcNetwork(r.source);
 if(r.delivery==='forward'&&!usdcForwardExecutionEnabled)throw Error('USDC automatic delivery signing not released');
 if(r.pending||r.sourceHash)throw Error('Existing request must be reconciled; never repeat a burn');
 const fresh=await quoteConventional(r.source,r.destination,r.speed,wallet,r.amount,r.delivery??'manual');
 if(BigInt(fresh.maxFee)>maxFee)throw Error('Circle fee increased above reviewed cap');
 if(r.approvalHash){
  const evidence=await independentRead(r.source,'approval receipt',async c=>{
   const receipt=await c.getTransactionReceipt({hash:r.approvalHash!});
   const tx=await c.getTransaction({hash:r.approvalHash!});
   if(!tx.to||!eq(tx.from,wallet)||tx.value!==0n||tx.blockHash!==receipt.blockHash||(await c.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw Error('Approval receipt identity mismatch');
   validateConventionalCalldata(r,'approval',r.source,tx.to,tx.input);
   return {status:receipt.status,blockHash:receipt.blockHash};
  });
  const receipt=requireAgreement(evidence);
  if(receipt.status!=='success')throw Error('Approval failed: cancel unburned transfer and review again');
 }
 const allowance=requireAgreement(await independentRead(r.source,'exact token allowance',c=>c.readContract({address:src.token,abi,functionName:'allowance',args:[wallet,src.tokenMessenger]})));
 if(allowance!==amount){
  if(r.approvalHash)throw Error('Exact approval not effective or changed');
  return send(provider,r,'approval',r.source,src.token,encodeFunctionData({abi,functionName:'approve',args:[src.tokenMessenger,amount]}));
 }
 r.phase='burn';save(r);
 const {tx}=mainnetDirectBurnPlan(r.source,r.destination,wallet,amount,r.speed,maxFee,r.delivery??'manual');
 return send(provider,r,'burn',r.source,getAddress(tx.to),tx.input);
}
export async function beginConventional(provider:EIP1193Provider,review:ConventionalReview){
 return withRecoveryLock(async()=>{
 assertReview(review);
 if(review.delivery==='forward'&&!usdcForwardExecutionEnabled)throw Error('USDC automatic delivery signing not released');
 if(active().length||new TransferJournal(localStorage,'mainnet').outstanding().length)throw Error('An existing mainnet transfer needs reconciliation');
 if(Date.now()-review.createdAt>120000||Date.now()<review.createdAt)throw Error('Quote expired; refresh');
 const r:ConventionalRecord={...review,id:crypto.randomUUID(),phase:'approval'};
 save(r);return sourceStep(provider,r);
 });
}
async function sourceBound(r:ConventionalRecord,message:Hex){
 if(!r.sourceHash)throw Error('Missing source transaction hash');
 const {amount,wallet,maxFee}=assertReview(r,true);
 const src=documentedUsdcNetwork(r.source);
 const {expected}=mainnetDirectBurnPlan(r.source,r.destination,wallet,amount,r.speed,maxFee,r.delivery??'manual');
 const verified=await independentRead(r.source,'source burn receipt / message',async c=>{
  const original=await c.getTransaction({hash:r.sourceHash!});
  if(original.value!==0n||!eq(original.hash,r.sourceHash!))throw Error('Source transaction mismatch');
  const proof=bindDirectUsdcIntent(original,message,expected);
  if(proof.maxFee!==maxFee)throw Error('Fee intent mismatch');
  const canonical=await inspectCanonicalSourceMessage(c,{chainId:src.chainId,hash:r.sourceHash!,transmitter:src.messageTransmitter,attestedMessage:message});
  if(original.blockNumber!==canonical.blockNumber||!original.blockHash||(r.speed==='SLOW'&&!canonical.finalityVerified))throw Error('Waiting for source confirmation/finality');
  const receipt=await c.getTransactionReceipt({hash:r.sourceHash!});
  if(receipt.blockHash!==original.blockHash)throw Error('Source receipt and transaction differ');
  return {proof,blockHash:receipt.blockHash,logIndex:canonical.logIndex};
 });
 const {proof}=requireAgreement(verified);
 return {proof,amount,wallet};
}
async function recordedMint(r:ConventionalRecord){
 if(!r.mintMessage||!r.mintAttestation||!/^0x(?:[0-9a-f]{2})+$/i.test(r.mintMessage)||!/^0x(?:[0-9a-f]{2})+$/i.test(r.mintAttestation))throw Error('Missing reserved mint message and attestation');
 // Successful canonical receiveMessage independently proves historical signature
 // acceptance on-chain; do not require that a later Iris API response be identical.
 const bound=await sourceBound(r,r.mintMessage);
 return {message:r.mintMessage,attestation:r.mintAttestation,...bound};
}
async function attested(r:ConventionalRecord){
 if(!r.sourceHash)throw Error('Missing source transaction hash');
 const response=await fetch('https://iris-api.circle.com/v2/messages/'+r.source+'?transactionHash='+r.sourceHash,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Circle attestation is not ready');
 const data=await response.json(),item=data?.messages?.[0];
 if(!Array.isArray(data.messages)||data.messages.length!==1||item.status!=='complete'||typeof item.message!=='string'||typeof item.attestation!=='string'||!/^0x(?:[0-9a-f]{2})+$/i.test(item.message)||!/^0x(?:[0-9a-f]{2})+$/i.test(item.attestation))throw Error('Waiting for a unique complete attestation from Circle');
 const message=item.message as Hex,attestation=item.attestation as Hex;
 const {proof,amount,wallet}=await sourceBound(r,message);
 const dst=documentedUsdcNetwork(r.destination);
 // Verify Circle signatures against on-chain enabled attesters on both independent destination RPCs.
 const configs=await independentRead(r.destination,'Circle attesters / contract identity',async c=>{
  const endpoint=await inspectEndpoint(c,r.destination,r.source,wallet);
  const config=await inspectAttesters(c,dst.messageTransmitter,dst.chainId);
  const signers=await verifyAttesterSignatures(message,attestation,config.enabled,config.threshold);
  return {fingerprints:endpoint.fingerprints,threshold:config.threshold,enabled:[...config.enabled].sort(),signers};
 });
 requireAgreement(configs);
 return {message,attestation,proof,amount,wallet,forwardCandidate:r.delivery==='forward'&&isHash(item.forwardTxHash)?item.forwardTxHash as Hex:undefined};
}
export async function continueConventional(provider:EIP1193Provider,id:string,manualFallback=false){
 return withRecoveryLock(async()=>{
 const r=active().find(x=>x.id===id);if(!r||r.pending)throw Error('No safe resumable transfer; inspect wallet for any unknown submission');
 if(!r.sourceHash)return sourceStep(provider,r);
 const sourceState=requireAgreement(await independentRead(r.source,'source receipt',async c=>{
  const [receipt,tx]=await Promise.all([c.getTransactionReceipt({hash:r.sourceHash!}),c.getTransaction({hash:r.sourceHash!})]);
  if(!tx.to||!eq(tx.from,r.wallet)||tx.value!==0n||tx.blockHash!==receipt.blockHash||(await c.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw Error('Source receipt identity mismatch');
  validateConventionalCalldata(r,'burn',r.source,tx.to,tx.input);
  if(receipt.status==='reverted'&&(await c.getBlock({blockTag:'finalized'})).number<receipt.blockNumber)throw Error('Waiting for source revert finality');
  return {status:receipt.status,hash:receipt.blockHash};
 }));
 if(sourceState.status==='reverted'){r.phase='cancelled';save(r);return 'Burn reverted and independently finalized; no USDC was burned.';}
 const dst=documentedUsdcNetwork(r.destination);
 const {message,attestation,proof,amount,wallet}=r.mintHash?await recordedMint(r):await attested(r);
 const used=requireAgreement(await independentRead(r.destination,'message nonce',c=>c.readContract({address:dst.messageTransmitter,abi:receiveAbi,functionName:'usedNonces',args:[proof.nonce as Hex]})));
 if(r.mintHash){
  const evidence=await independentRead(r.destination,'mint receipt',async c=>{
   const [receipt,tx]=await Promise.all([c.getTransactionReceipt({hash:r.mintHash!}),c.getTransaction({hash:r.mintHash!})]);
   if((await c.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash||tx.blockHash!==receipt.blockHash||receipt.transactionHash!==tx.hash)throw Error('Destination receipt is not canonical');
   if(!tx.to||!eq(tx.to,dst.messageTransmitter)||!eq(tx.from,wallet)||tx.value!==0n)throw Error('Destination transaction identity mismatch');
   validateConventionalCalldata(r,'mint',r.destination,tx.to,tx.input,{message,attestation});
   if(receipt.status==='reverted'){
    const finalized=await c.getBlock({blockTag:'finalized'});
    if(finalized.number<receipt.blockNumber||used!==0n)throw Error('Wait for finalized revert and unused nonce');
    return {status:'reverted',blockHash:receipt.blockHash};
   }
   if(used!==1n)throw Error('Destination nonce not consumed');
   const transfers=receipt.logs.filter(l=>eq(l.address,dst.token)).flatMap(l=>{try{const event=decodeEventLog({abi,data:l.data,topics:l.topics});return event.eventName==='Transfer'&&eq(event.args.from,zero)&&eq(event.args.to,wallet)?[event.args.value]:[];}catch{return [];}});
   if(transfers.length!==1||transfers[0]!==amount-proof.feeExecuted)throw Error('Exact USDC mint receipt not verified');
   return {status:'success',blockHash:receipt.blockHash,received:transfers[0].toString()};
  });
  const receipt=requireAgreement(evidence);
  if(receipt.status==='reverted'){delete r.mintHash;delete r.mintMessage;delete r.mintAttestation;save(r);return 'Mint reverted; review and retry the same burn.';}
  r.phase='settled';save(r);return 'USDC minted; both RPCs confirmed destination receipt and nonce.';
 }
 if(used!==0n)throw Error('Message nonce already consumed; verify destination transaction; do not mint again');
 if(r.delivery==='forward'&&!manualFallback)return 'Attestation verified; waiting for Circle automatic forwarding. No new transaction submitted.';
 return send(provider,r,'mint',r.destination,dst.messageTransmitter,encodeFunctionData({abi:receiveAbi,functionName:'receiveMessage',args:[message,attestation]}),{message,attestation});
 });
}
// Hash recovery does not infer a failure or release an unknown reservation. It
// accepts only the exact reserved wallet transaction verified on both RPCs.
export async function recoverConventionalHash(id:string,hash:Hex){
 return withRecoveryLock(async()=>{
 const r=active().find(x=>x.id===id);
 if(!r||!r.pending||!Number.isSafeInteger(r.pendingNonce)||!isHash(hash))throw Error('No unresolved wallet request or invalid transaction hash');
 const kind=r.pending,domain=kind==='mint'?r.destination:r.source;
 const mint=kind==='mint'?await recordedMint(r):undefined;
 const observations=await independentRead(domain,'reserved transaction recovery',async c=>{
  const tx=await c.getTransaction({hash});
  if(!tx.to||!eq(tx.from,r.wallet)||tx.nonce!==r.pendingNonce||tx.value!==0n||!eq(tx.hash,hash))throw Error('Transaction differs from reserved wallet request');
  validateConventionalCalldata(r,kind,domain,tx.to,tx.input,mint);
  return {hash:tx.hash,nonce:tx.nonce,input:tx.input,to:tx.to};
 });
 requireAgreement(observations);
 if(kind==='approval')r.approvalHash=hash;
 else if(kind==='burn'){r.sourceHash=hash;r.phase='mint';}
 else r.mintHash=hash;
 delete r.pending;delete r.pendingNonce;save(r);
 });
}
export async function cancelConventional(id:string){
 return withRecoveryLock(async()=>{
 const r=active().find(x=>x.id===id);
 if(!r||r.pending||r.sourceHash)throw Error('Cannot cancel a potentially broadcast burn');
 r.phase='cancelled';save(r);
 });
}

 // Import only a canonical successful direct burn belonging to the connected wallet.
 // Never submit a transaction or infer settlement during import.
 export async function importConventionalBurn(source:number,hash:Hex,wallet:Address){
 return withRecoveryLock(async()=>{
 if(!isHash(hash)||![0,1,2,3,6,7].includes(source))throw Error('Invalid source network or transaction hash');
 const existing=conventionalRecords().find(r=>r.sourceHash&&eq(r.sourceHash,hash));
 if(existing){if(!eq(existing.wallet,wallet))throw Error('Wallet mismatch');return existing;}
 if(active().some(r=>r.pending||!r.sourceHash))throw Error('Reconcile unresolved wallet submission before importing another');
 const src=documentedUsdcNetwork(source);
 const observations=await independentRead(source,'original burn import',async c=>{
 const [tx,receipt]=await Promise.all([c.getTransaction({hash}),c.getTransactionReceipt({hash})]);
 if(!tx.to||!eq(tx.to,src.tokenMessenger)||!eq(tx.from,wallet)||!eq(tx.hash,hash)||tx.value!==0n||receipt.status!=='success'||tx.blockHash!==receipt.blockHash||(await c.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw Error('Original successful burn not verified');
 const decoded=decodeFunctionData({abi:[...directBurnAbi,...forwardBurnAbi],data:tx.input});
 const delivery:UsdcDelivery=decoded.functionName==='depositForBurnWithHook'?'forward':'manual';
 const [units,destination,,,,maxFee,threshold]=decoded.args;
 if(threshold!==1000&&threshold!==2000)throw Error('Unsupported finality threshold');
 const review:ConventionalReview={source,destination,wallet:getAddress(wallet),amount:formatUnits(units,6),maxFee:String(maxFee),speed:threshold===1000?'FAST':'SLOW',delivery,createdAt:0};
 validateConventionalCalldata(review,'burn',source,tx.to,tx.input);
 return {review,blockHash:receipt.blockHash};
 });
 const {review}=requireAgreement(observations);
 const record:ConventionalRecord={...review,createdAt:Date.now(),id:crypto.randomUUID(),phase:'mint',sourceHash:hash};
 save(record);return record;
 });
 }

 // Bounded recent discovery. Candidates are not trusted until import verifies the exact burn.
 const burnDiscoveryAbi=parseAbi(['event DepositForBurn(address indexed burnToken,uint256 amount,address indexed depositor,bytes32 mintRecipient,uint32 destinationDomain,bytes32 destinationTokenMessenger,bytes32 destinationCaller,uint256 maxFee,uint32 indexed minFinalityThreshold,bytes hookData)']);
export async function discoverConventionalBurns(wallet:Address,lookback=2000,backfill=false,domains:readonly number[]=[0,6],onProgress?:(source:number,done:number,total:number)=>void,signal?:AbortSignal){
 if(!domains.length||domains.some(d=>![0,1,2,3,6,7].includes(d)))throw Error('Unsupported discovery network');
 if(!Number.isSafeInteger(lookback)||lookback<1||lookback>20000)throw Error('Invalid historical scan range');
 const partial=new Map<number,{source:number;hash:Hex}[]>();
 const results=await Promise.allSettled([...new Set(domains)].map(async source=>{
 const n=documentedUsdcNetwork(source);
 const cacheKey='circle-discovery-v1:'+getAddress(wallet).toLowerCase()+':'+source+':'+n.token.toLowerCase();
 let hashes:Hex[]=[];
 let cachedBounds:{from:bigint;to:bigint}|undefined;
 try{
  const stored=JSON.parse(localStorage.getItem(cacheKey)??'null'),bounds=stored?.lastScan;
  if(Array.isArray(stored?.hashes))hashes=stored.hashes.filter(isHash).slice(0,10000);
  if(Array.isArray(stored?.hashes)&&stored.hashes.every(isHash)&&/^\d+$/.test(bounds?.from)&&/^\d+$/.test(bounds?.to)){
   const from=BigInt(bounds.from),to=BigInt(bounds.to);if(from<=to)cachedBounds={from,to};
  }
 }catch{/* Continue with empty cache. */}
 // Candidates are untrusted until individual receipt verification, but retain
 // previously discovered hashes even if the RPC head lookup itself fails.
 partial.set(source,hashes.map(hash=>({source,hash})));
 if(signal?.aborted)throw Error('Scan cancelled');
 const heads=await independentRead(source,'discovery head',c=>c.getBlockNumber());
 if(signal?.aborted)throw Error('Scan cancelled');
 const end=heads.reduce((a,b)=>a<b?a:b);
 const requestedStart=end>=BigInt(lookback-1)?end-BigInt(lookback-1):0n;
 let checkpoint=cachedBounds&&cachedBounds.to<=end&&cachedBounds.from<=requestedStart&&cachedBounds.to>=requestedStart?cachedBounds:undefined;
 const overlap=128n;
 const resume=checkpoint&&checkpoint.to>overlap?checkpoint.to-overlap:0n;
 let start=resume>requestedStart?resume:requestedStart;
 let scanEnd=end;
 if(backfill){
  if(!checkpoint)throw Error('Complete a recent scan before historical backfill');
  if(checkpoint.from===0n)return hashes.map(hash=>({source,hash}));
  scanEnd=checkpoint.from-1n;start=scanEnd>=1999n?scanEnd-1999n:0n;
 }
 const total=Number(scanEnd-start+1n);
 let done=0;
 onProgress?.(source,done,total);
 // Backfill from the existing boundary towards older blocks so every
 // successful batch extends contiguous coverage and can be saved immediately.
 for(let cursor=backfill?scanEnd:start;backfill?cursor>=start:cursor<=scanEnd;){
 const batch=backfill?(cursor-499n>start?cursor-499n:start):cursor;
 const batchEnd=backfill?cursor:(batch+499n<scanEnd?batch+499n:scanEnd);
 if(signal?.aborted)throw Error('Scan cancelled');
 const readBatch=()=>independentRead(source,'recent wallet burns',async c=>{
 const logs:{transactionHash:Hex|null}[]=[];
 for(let from=batch;from<=batchEnd;from+=500n){const to=batchEnd;
 const readRange=async(lo:bigint,hi:bigint):Promise<void>=>{
 if(signal?.aborted)throw Error('Scan cancelled');
 try{logs.push(...await c.getLogs({address:n.tokenMessenger,event:burnDiscoveryAbi[0],args:{burnToken:n.token,depositor:getAddress(wallet)},fromBlock:lo,toBlock:hi,strict:true}));}
 catch(e){if(/429|rate.limit|too many requests/i.test(String(e))||hi-lo<25n||!/range|limit|too many|timeout|timed out|413|response size/i.test(String(e)))throw e;const mid=(lo+hi)/2n;await readRange(lo,mid);await readRange(mid+1n,hi);}
 };
 await readRange(from,to);
 }
 return [...new Set(logs.map(l=>l.transactionHash).filter(isHash))].sort();
 },30000);
 let observations:Awaited<ReturnType<typeof readBatch>>|undefined;
 for(let attempt=0;attempt<3;attempt++){if(signal?.aborted)throw Error('Scan cancelled');try{observations=await readBatch();break;}catch(e){if(attempt===2||!/rate limited|timed out|not available within|quorum unavailable/i.test(String(e)))throw e;await new Promise(resolve=>setTimeout(resolve,4000*2**attempt));}}
 if(!observations)throw Error('Scan unavailable');
 if(signal?.aborted)throw Error('Scan cancelled');
 const fresh=requireAgreement(observations);
 hashes=[...new Set([...fresh,...hashes])].slice(0,10000);
 partial.set(source,hashes.map(hash=>({source,hash})));
 done+=Number(batchEnd-batch+1n);
 // Only an agreed batch can advance coverage; retain any already verified tail.
 checkpoint=backfill?{from:batch,to:checkpoint!.to}:{from:checkpoint?.from??batch,to:checkpoint&&checkpoint.to>batchEnd?checkpoint.to:batchEnd};
 try{localStorage.setItem(cacheKey,JSON.stringify({hashes,lastScan:{from:String(checkpoint.from),to:String(checkpoint.to)},updatedAt:Date.now()}));}catch{}
 onProgress?.(source,done,total);
 if(backfill?batch===start:batchEnd===scanEnd)break;
 cursor=backfill?batch-1n:batchEnd+1n;
 await new Promise(resolve=>setTimeout(resolve,750));
 }
 return hashes.map(hash=>({source,hash}));
 }));
 return {candidates:results.flatMap((r,i)=>r.status==='fulfilled'?r.value:partial.get([...new Set(domains)][i])??[]),incomplete:results.some(r=>r.status==='rejected'),failures:results.flatMap((r,i)=>r.status==='rejected'?[{source:[...new Set(domains)][i],reason:r.reason instanceof Error?r.reason.message.split('\n')[0]:'Unknown RPC scan error'}]:[])};
 }

 // Read-only status inspection; never authorizes a mint or marks a consumed nonce settled.
 export async function inspectConventionalRedemption(id:string){
 const r=conventionalRecords().find(x=>x.id===id);
 if(!r||!r.sourceHash||r.pending)throw Error('No safely inspectable source burn');
 const {proof}=r.mintHash?await recordedMint(r):await attested(r);
 const dst=documentedUsdcNetwork(r.destination);
 const used=requireAgreement(await independentRead(r.destination,'redemption status',c=>c.readContract({address:dst.messageTransmitter,abi:receiveAbi,functionName:'usedNonces',args:[proof.nonce as Hex]})));
 if(used===0n)return r.delivery==='forward'?'Attestation verified — waiting for Circle automatic delivery.':'Attestation verified — nonce unused; redemption not yet confirmed.';
 if(used===1n)return 'Nonce consumed — destination receipt must be verified before marking completed.';
 throw Error('Unexpected destination nonce state');
 }

 // Recover an externally submitted direct mint using canonical receipt evidence.
 export async function recoverConventionalMint(id:string,hash:Hex){
 return withRecoveryLock(async()=>{
 const r=active().find(x=>x.id===id);
 if(!r||!r.sourceHash||r.pending||r.mintHash||!isHash(hash))throw Error('No eligible transfer for destination recovery');
 const {message,proof,amount,wallet}=await attested(r);
 const dst=documentedUsdcNetwork(r.destination);
 const evidence=requireAgreement(await independentRead(r.destination,'external mint recovery',async c=>{
 const [tx,receipt,used]=await Promise.all([c.getTransaction({hash}),c.getTransactionReceipt({hash}),c.readContract({address:dst.messageTransmitter,abi:receiveAbi,functionName:'usedNonces',args:[proof.nonce as Hex]})]);
 if(!tx.to||!eq(tx.to,dst.messageTransmitter)||!eq(tx.hash,hash)||!eq(receipt.transactionHash,hash)||tx.value!==0n||receipt.status!=='success'||used!==1n||tx.blockHash!==receipt.blockHash||(await c.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw Error('Canonical destination settlement not verified');
 const decoded=decodeFunctionData({abi:receiveAbi,data:tx.input});
 if(decoded.functionName!=='receiveMessage'||!eq(decoded.args[0],message))throw Error('Destination message differs from original burn');
 const transfers=receipt.logs.filter(l=>eq(l.address,dst.token)).flatMap(l=>{try{const event=decodeEventLog({abi,data:l.data,topics:l.topics});return event.eventName==='Transfer'&&eq(event.args.from,zero)&&eq(event.args.to,wallet)?[event.args.value]:[];}catch{return [];}});
 if(transfers.length!==1||transfers[0]!==amount-proof.feeExecuted)throw Error('Exact destination mint not verified');
 return {blockHash:receipt.blockHash,attestation:decoded.args[1]};
 }));
 r.mintHash=hash;r.mintMessage=message;r.mintAttestation=evidence.attestation;r.phase='settled';save(r);
 return 'External redemption verified on both RPCs.';
 });
 }

 // Search recent destination mint events; each candidate requires full receipt verification.
 export async function discoverConventionalMint(id:string){
 const r=active().find(x=>x.id===id);
 if(!r||!r.sourceHash||r.pending||r.mintHash)return false;
 const {proof,amount,wallet,forwardCandidate}=await attested(r);
 const dst=documentedUsdcNetwork(r.destination);
 const used=requireAgreement(await independentRead(r.destination,'destination discovery nonce',c=>c.readContract({address:dst.messageTransmitter,abi:receiveAbi,functionName:'usedNonces',args:[proof.nonce as Hex]})));
 if(used!==1n)return false;
 if(forwardCandidate){try{await recoverConventionalMint(id,forwardCandidate);return true;}catch{/* Untrusted status hint; fall back to receipt scan. */}}
 const heads=await independentRead(r.destination,'destination discovery head',c=>c.getBlockNumber());
 const end=heads.reduce((a,b)=>a<b?a:b),start=end>2000n?end-2000n:0n;
 const hashes=requireAgreement(await independentRead(r.destination,'recent destination mint events',async c=>{
 const logs=await c.getLogs({address:dst.token,event:abi[5],args:{from:zero,to:wallet},fromBlock:start,toBlock:end});
 return [...new Set(logs.filter(l=>l.args.value===amount-proof.feeExecuted).map(l=>l.transactionHash).filter(isHash))].sort();
 }));
 for(const hash of hashes){try{await recoverConventionalMint(id,hash);return true;}catch{/* Candidate is not verified; never infer settlement. */}}
 return false;
 }
