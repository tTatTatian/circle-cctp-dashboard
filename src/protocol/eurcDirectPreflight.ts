import {decodeFunctionResult,getAddress,keccak256,parseAbi,serializeTransaction,size} from 'viem';
import {verifyEurcQuoteSignature} from './eurcQuoteSignature';
import {verifyEurcQuoteDeadline} from './eurcQuoteDeadline';
import {buildEurcSourcePlan,quoteEurcDirect,type EurcBoundQuote,type EurcDirectRequest,type EurcPlannedCall} from './eurcDirectPlan';
import {fetchMainnetEurcRegistry,mainnetEurcTokenId} from './cctpxRegistry';
import {verifyCctpxContractIdentity} from './cctpxContractIdentity';
import {cctpxServiceAddresses} from './cctpxDecoder';
import {independentRead} from './conventionalRpc';
import {requireAgreement} from './conventionalCctp';
import {validateStablecoinAmount} from './bridgeKit';

const service=getAddress(cctpxServiceAddresses.mainnet);
const managerAbi=parseAbi(['function resolveTokenAddress(bytes32) view returns (address)','function resolveTokenManager(bytes32) view returns (address)','function isTrustedDomain(uint32) view returns (bool)']);
const tokenAbi=parseAbi(['function decimals() view returns (uint8)','function balanceOf(address) view returns (uint256)','function allowance(address,address) view returns (uint256)','function approve(address,uint256) returns (bool)']);
const oracle=getAddress('0x420000000000000000000000000000000000000f');
const gasOracleAbi=parseAbi(['function getL1FeeUpperBound(uint256) view returns (uint256)']);
const maxSafe=BigInt(Number.MAX_SAFE_INTEGER);
export function parseEurcFastCapacity(payload:unknown){
 if(!payload||typeof payload!=='object'||!Array.isArray((payload as {allowances?:unknown}).allowances))throw Error('Invalid Circle fast allowance response');
 const rows=(payload as {allowances:unknown[]}).allowances.filter((x):x is {tokenId:string;allowance:unknown}=>!!x&&typeof x==='object'&&typeof (x as {tokenId?:unknown}).tokenId==='string'&&(x as {tokenId:string}).tokenId.toLowerCase()===mainnetEurcTokenId);
 if(rows.length!==1)throw Error('EURC fast capacity missing or ambiguous');
 const raw=rows[0].allowance;
 if(typeof raw!=='string'&&typeof raw!=='number')throw Error('Invalid EURC fast capacity');
 const text=String(raw);
 if(!/^\d{1,72}(?:\.\d{1,72})?$/.test(text))throw Error('Invalid EURC fast capacity precision');
 const [whole,fraction='']=text.split('.');
 const units=BigInt(whole)*1000000n+BigInt(fraction.slice(0,6).padEnd(6,'0'));
 if(units>(1n<<256n)-1n||(typeof raw==='number'&&units>maxSafe))throw Error('Unsafe EURC fast capacity magnitude');
 // Numeric JSON can round at a micro-unit boundary. Reserve one micro-unit
 // when the API supplied more than six decimal places; strings floor exactly.
 return typeof raw==='number'&&fraction.length>6&&units>0n?units-1n:units;
}
// EIP-7702 delegated EOAs can originate ordinary direct transactions; other
// deployed contract accounts cannot use this exact nonce/calldata executor.
export function classifyEurcWalletCode(code:string|undefined){
 const normalized=(code??'0x').toLowerCase();
 if(normalized==='0x')return {kind:'EOA' as const,code:normalized};
 if(/^0xef0100[0-9a-f]{40}$/.test(normalized)&&normalized.slice(8)!=='0'.repeat(40))return {kind:'EIP-7702' as const,code:normalized};
 throw Error('This is a contract wallet, not an EOA or EIP-7702 delegated EOA. Direct EURC requires ordinary wallet transactions; smart-account batches are not supported.');
}
export async function liveEurcFastCapacity(amount:bigint){
 const response=await fetch('https://iris-api.circle.com/v2/cctpx/allowances',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Circle EURC fast allowance unavailable ('+response.status+')');
 const capacity=parseEurcFastCapacity(await response.json());
 if(capacity<amount)throw Error('Insufficient EURC Fast Transfer capacity; choose Standard explicitly');
 return capacity;
}
export function combineEurcGasFees(input:{nativeFeeWei:bigint;gas:readonly bigint[];gasPrice:readonly bigint[];l1Fee:readonly bigint[];source:number}){
 const {nativeFeeWei,gas,gasPrice,l1Fee,source}=input;
 if(![0,6].includes(source)||nativeFeeWei<0n||gas.length!==2||gasPrice.length!==2||gas.some(v=>v<=0n)||gasPrice.some(v=>v<=0n)||l1Fee.length!==2||l1Fee.some(v=>source===6?v<=0n:v!==0n))throw Error('Incomplete independent gas observations');
 const max=(a:readonly bigint[])=>a.reduce((m,v)=>v>m?v:m,0n);
 const buffer=(n:bigint)=>(n*120n+99n)/100n;
 const gasLimit=buffer(max(gas)),gasPriceLimit=buffer(max(gasPrice)),l1EstimateWei=max(l1Fee);
 return {gasLimit,gasPriceLimit,l1EstimateWei,nativeFeeWei,estimatedTotalWei:nativeFeeWei+gasLimit*gasPriceLimit+l1EstimateWei,strictFutureL1CeilingVerified:source===0};
}
export async function observeEurcEndpoint(domain:number,other:number,token:string,manager:string){
 const heads=await independentRead(domain,'EURC preflight heads',c=>c.getBlockNumber());
 const anchor=heads[0]<heads[1]?heads[0]:heads[1];
 return requireAgreement(await independentRead(domain,'EURC contract identity',async c=>{
  const identity=await verifyCctpxContractIdentity(c,domain,anchor);
  const [resolvedToken,resolvedManager,trusted,decimals,code]=await Promise.all([
   c.readContract({address:service,abi:managerAbi,functionName:'resolveTokenAddress',args:[mainnetEurcTokenId],blockNumber:anchor}),
   c.readContract({address:service,abi:managerAbi,functionName:'resolveTokenManager',args:[mainnetEurcTokenId],blockNumber:anchor}),
   c.readContract({address:service,abi:managerAbi,functionName:'isTrustedDomain',args:[other],blockNumber:anchor}),
   c.readContract({address:getAddress(token),abi:tokenAbi,functionName:'decimals',blockNumber:anchor}),
   c.getBytecode({address:getAddress(token),blockNumber:anchor})
  ]);
  if(getAddress(resolvedToken)!==getAddress(token)||getAddress(resolvedManager)!==getAddress(manager)||!trusted||decimals!==6||!code||code==='0x'||(await c.getBlock({blockNumber:anchor})).hash!==identity.blockHash)throw Error('EURC token, manager or remote domain verification failed');
  return {...identity,token:getAddress(token),manager:getAddress(manager),tokenCodeHash:keccak256(code),trusted,decimals};
 },90000));
}
async function observeWallet(request:EurcDirectRequest,token:string,manager:string){
 const wallet=getAddress(request.wallet);
 const heads=await independentRead(request.source,'EURC wallet heads',c=>c.getBlockNumber());
 const anchor=heads[0]<heads[1]?heads[0]:heads[1];
 return requireAgreement(await independentRead(request.source,'EURC wallet balances',async c=>{
  const [block,balance,allowance,nativeBalance,code]=await Promise.all([
   c.getBlock({blockNumber:anchor}),c.readContract({address:getAddress(token),abi:tokenAbi,functionName:'balanceOf',args:[wallet],blockNumber:anchor}),
   c.readContract({address:getAddress(token),abi:tokenAbi,functionName:'allowance',args:[wallet,getAddress(manager)],blockNumber:anchor}),c.getBalance({address:wallet,blockNumber:anchor}),c.getBytecode({address:wallet,blockNumber:anchor})
  ]);
  const account=classifyEurcWalletCode(code);
  if(!block.hash||(await c.getBlock({blockNumber:anchor})).hash!==block.hash)throw Error('Wallet balance observation changed');
  return {anchor,blockHash:block.hash,balance,allowance,nativeBalance,account};
 }));
}
async function estimateAction(domain:number,call:EurcPlannedCall,approval:boolean){
 const snapshots=await independentRead(domain,'EURC exact call simulation',async c=>{
  const [result,gas,price,pending,latest]=await Promise.all([c.call({account:call.from,to:call.to,data:call.data,value:call.value}),c.estimateGas({account:call.from,to:call.to,data:call.data,value:call.value}),c.getGasPrice(),c.getTransactionCount({address:call.from,blockTag:'pending'}),c.getTransactionCount({address:call.from,blockTag:'latest'})]);
  if(approval?(!result.data||decodeFunctionResult({abi:tokenAbi,functionName:'approve',data:result.data})!==true):(result.data!==undefined&&result.data!=='0x'))throw Error('Unexpected EURC exact call simulation result');
  if(pending!==latest)throw Error('Unresolved pending source wallet nonce');
  return {gas,price,pending};
 },30000);
 if(snapshots[0].pending!==snapshots[1].pending)throw Error('Source nonce disagreement');
 const common={nativeFeeWei:call.value,gas:snapshots.map(x=>x.gas),gasPrice:snapshots.map(x=>x.price),source:domain};
 let fees=combineEurcGasFees({...common,l1Fee:domain===6?[1n,1n]:[0n,0n]});
 if(domain===6){
  const raw=serializeTransaction({type:'legacy',chainId:call.chainId,to:call.to,data:call.data,value:call.value,gas:fees.gasLimit,gasPrice:fees.gasPriceLimit,nonce:snapshots[0].pending});
  const observations=await independentRead(domain,'EURC Base L1 data fee',async c=>{
   const code=await c.getBytecode({address:oracle});
   if(!code||code==='0x')throw Error('Base L1 gas oracle missing');
   const fee=await c.readContract({address:oracle,abi:gasOracleAbi,functionName:'getL1FeeUpperBound',args:[BigInt(size(raw))]});
   return {fee,codeHash:keccak256(code)};
  });
  if(observations[0].codeHash!==observations[1].codeHash)throw Error('Base gas oracle mismatch');
  fees=combineEurcGasFees({...common,l1Fee:observations.map(x=>x.fee)});
 }
 return {...fees,nonce:snapshots[0].pending,simulationCorroborated:true as const};
}
// Fee discovery is read-only and does not grant execution permission.
export async function inspectEurcProtocolFee(request:EurcDirectRequest){
 const result=await quoteEurcDirect(request);
 const signature=await verifyEurcQuoteSignature(request.source,result.quote.signedQuote);
 const expiry=await verifyEurcQuoteDeadline(request.source,result.plan.quoteExpiryRaw);
 if(!signature.quoteSignatureVerified||!expiry.expiryVerified||Date.now()-result.quote.requestedAt>120000)throw Error('Circle fee quote expired or could not be verified; calculate again');
 return {...result,signature,expiry};
}
export function eurcFundingEstimate(balance:bigint,actionCost:bigint,remainingQuotedFee:bigint){
 if([balance,actionCost,remainingQuotedFee].some(x=>x<0n))throw Error('Invalid ETH funding observation');
 const minimum=actionCost+remainingQuotedFee;
 return {minimumWei:minimum,shortfallWei:balance<minimum?minimum-balance:0n,sufficient:balance>=minimum};
}
export async function inspectEurcDirectPreflight(request:EurcDirectRequest,maxProtocolFeeWei:bigint,reviewedQuote?:EurcBoundQuote){
 const snapshot={...request};
 const amount=validateStablecoinAmount(snapshot.amount);
 const registry=await fetchMainnetEurcRegistry(snapshot.source,snapshot.destination);
 const src=registry.deployments.find(d=>d.domainId===snapshot.source),dst=registry.deployments.find(d=>d.domainId===snapshot.destination);
 if(!src||!dst||![0,6].includes(snapshot.source)||![0,6].includes(snapshot.destination)||snapshot.source===snapshot.destination||getAddress(snapshot.wallet)!==getAddress(snapshot.recipient))throw Error('Unsupported direct EURC route');
 const [sourceIdentity,destinationIdentity,wallet]=await Promise.all([
  observeEurcEndpoint(snapshot.source,snapshot.destination,src.tokenAddress,src.tokenManagerAddress),
  observeEurcEndpoint(snapshot.destination,snapshot.source,dst.tokenAddress,dst.tokenManagerAddress),
  observeWallet(snapshot,src.tokenAddress,src.tokenManagerAddress)
 ]);
 if(wallet.balance<amount)throw Error('Insufficient EURC balance');
 const fastCapacity=snapshot.speed==='FAST'?await liveEurcFastCapacity(amount):null;
 const {quote,plan}=reviewedQuote?{quote:reviewedQuote,plan:buildEurcSourcePlan(snapshot,registry,reviewedQuote,maxProtocolFeeWei)}:await quoteEurcDirect(snapshot,maxProtocolFeeWei);
 if(wallet.allowance!==0n&&wallet.allowance!==amount)throw Error('Existing allowance differs from exact amount; revoke it before a new review');
 const action:'transfer'|'approval'=wallet.allowance===amount?'transfer':'approval';
 const selected=action==='transfer'?plan.transfer:plan.approval;
 const gas=await estimateAction(snapshot.source,selected,action==='approval');
 const funding=eurcFundingEstimate(wallet.nativeBalance,gas.estimatedTotalWei,action==='approval'?plan.nativeFeeWei:0n);
 const signature=await verifyEurcQuoteSignature(snapshot.source,quote.signedQuote);
 const expiry=await verifyEurcQuoteDeadline(snapshot.source,plan.quoteExpiryRaw);
 if(Date.now()-quote.requestedAt>120000)throw Error('Quote expired during preflight; request a fresh quote');
 return {request:snapshot,quote,plan,sourceIdentity,destinationIdentity,wallet,fastCapacity,action,gas,funding,expiry,signature,fullTransferFeeEstimateAvailable:action==='transfer',executionAuthorized:false as const};
}
// A successful RPC simulation is evidence only. Approval-first requires a
// second fresh quote and transfer simulation. Base L1 future fee ceiling and
// wallet execution and settlement remain separate release checks.
