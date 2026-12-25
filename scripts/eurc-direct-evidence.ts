import {verifyEurcQuoteSignature} from '../src/protocol/eurcQuoteSignature';
import {verifyEurcQuoteDeadline} from '../src/protocol/eurcQuoteDeadline';
import {decodeCctpxSignedQuote} from '../src/protocol/cctpxSignedQuote';
import {mainnetEurcTokenId} from '../src/protocol/cctpxRegistry';
import {directEurcQuoteRequest,quoteEurcDirect} from '../src/protocol/eurcDirectPlan';
import {observeEurcEndpoint,liveEurcFastCapacity} from '../src/protocol/eurcDirectPreflight';
import {fetchMainnetEurcRegistry} from '../src/protocol/cctpxRegistry';
import {readEthUsdRate,formatEthUsd} from '../src/protocol/ethUsdDisplay';
import {writeFileSync} from 'node:fs';
const wallet='0x1111111111111111111111111111111111111111'; // public quote-only fixture; no private key
const report:{kind:string;route?:string;status:string;details?:unknown}[]=[];
async function check(kind:string,route:string,run:()=>Promise<unknown>){
 try{report.push({kind,route,status:'observed',details:await run()});}
 catch(e){report.push({kind,route,status:'unavailable',details:e instanceof Error?e.message.split('\n')[0]:String(e)});}
}
async function main(){
 const registry=await fetchMainnetEurcRegistry(6,0);
 // Sequential route identity and quote checks avoid unnecessary public RPC bursts.
 for(const d of registry.deployments){
  await check('deployment',String(d.domainId),()=>observeEurcEndpoint(d.domainId,d.domainId===6?0:6,d.tokenAddress,d.tokenManagerAddress));
 }
 await check('fast allowance shape','EURC',async()=>{
  const response=await fetch('https://iris-api.circle.com/v2/cctpx/allowances',{signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const raw=await response.json();
  return raw.allowances?.filter((r:any)=>r.tokenId?.toLowerCase()===mainnetEurcTokenId).map((r:any)=>({tokenId:r.tokenId,allowance:String(r.allowance),valueType:typeof r.allowance}));
 });
 await check('fast allowance','EURC',()=>liveEurcFastCapacity(1000000n));
 for(const [source,destination] of [[6,0],[0,6]]){
  for(const speed of ['SLOW','FAST'] as const){
   await check('quote shape',source+'→'+destination+' '+speed,async()=>{
    const q=directEurcQuoteRequest({source,destination,wallet,recipient:wallet,amount:'1',speed});
    const response=await fetch(q.url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q.body),signal:AbortSignal.timeout(15000),redirect:'error'});
    if(!response.ok)throw Error('HTTP '+response.status);
    const raw=await response.json(),decoded=decodeCctpxSignedQuote(raw.signedQuote);
    return {items:decoded.items,feeToken:decoded.feeToken,expiry:decoded.expiry,feeTotalAmount:raw.feeTotalAmount,responseKeys:Object.keys(raw),signatureVerified:false};
   });
   await check('direct Iris quote',source+'→'+destination+' '+speed,async()=>{
    const {plan,quote}=await quoteEurcDirect({source,destination,amount:'1',wallet,recipient:wallet,speed},10n**18n);
    const signature=await verifyEurcQuoteSignature(source,quote.signedQuote);
    const expiry=await verifyEurcQuoteDeadline(source,plan.quoteExpiryRaw);
    return {signature,expiry,forwardArgsVerified:plan.forwardArgsVerified,nativeFeeWei:plan.nativeFeeWei,nativePreFinalityFeeWei:plan.nativePreFinalityFeeWei,quoteHash:plan.quoteHash,quoteExpiryRaw:plan.quoteExpiryRaw,executionAuthorized:false};
   });
  }
 }
 await check('USD display','Base',async()=>{const rate=await readEthUsdRate(6);return {rate,example:formatEthUsd(1000000000000000n,rate)};});
 // Read-only probe of cheaper self-redeemed EURC. No wallet access.
 for(const speed of ['SLOW','FAST'] as const)await check('manual delivery quote','6→0 '+speed,async()=>{
  const {plan,quote}=await quoteEurcDirect({source:6,destination:0,amount:'1',wallet,recipient:wallet,speed,delivery:'manual'});
  const signature=await verifyEurcQuoteSignature(6,quote.signedQuote);
  const expiry=await verifyEurcQuoteDeadline(6,plan.quoteExpiryRaw);
  return {signature,expiry,items:plan.feeItems,nativeFeeWei:plan.nativeFeeWei,executionAuthorized:false};
 });
 for(const chain of [1,8453])for(const address of ['0x0931dC7Af6d6b113C93016a59f3016E3405848Cd','0x3efBD12C6BE0F0603f144b86097922230AF89157']){
  await check('Sourcify fee-source excerpts',chain+':'+address,async()=>{
   const response=await fetch('https://sourcify.dev/server/v2/contract/'+chain+'/'+address+'?fields=sources,abi,runtimeBytecode',{signal:AbortSignal.timeout(30000),redirect:'error'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const result=await response.json(),snippets:unknown[]=[];
   for(const [file,value] of Object.entries(result.sources??{})){
    if(!/FeeUtils|EIP712TypeHashes|SignedQuoteLib|FeeManager\.sol|CrossChainTokenService\.sol|EIP712Domain/.test(file))continue;
    const text=typeof value==='string'?value:(value as {content?:string})?.content;
    if(!text)continue;
    const lines=text.split('\n');
    const hits=lines.map((line,i)=>({line,i})).filter(x=>/quoteArgs\[[0-9]|buildProtocol|FEE_TYPE_PROTOCOL|_domainSeparator|_HASHED_NAME|_HASHED_VERSION|TYPEHASH|_verifySignedQuote|_verifyExpiry|isTrustedQuoteSigner|_buildForwardFeeRequest|_buildProtocolFeeRequest|buildForwardFeeRequest|request.required|\.required\)|\.required &&|MissingQuote|buildTransferFeeRequests/.test(x.line)).slice(0,60);
    snippets.push({file,excerpts:hits.map(({i})=>({line:i+1,context:lines.slice(Math.max(0,i-5),i+26).join('\n')}))});
   }
   return {runtimeMatch:result.runtimeMatch,sourceFiles:Object.keys(result.sources??{}),snippets,feeAbi:(result.abi??[]).filter((x:any)=>x.type==='function'&&/quote|signer/i.test(x.name))};
  });
 }
}
main().catch(e=>report.push({kind:'registry',status:'unavailable',details:String(e)})).finally(()=>{
 const json=JSON.stringify({executionAuthorized:false,report},(_,v)=>typeof v==='bigint'?v.toString():v,2);
 writeFileSync('eurc-direct-evidence.json',json);console.log(json);
 if(report.filter(r=>['deployment','fast allowance','direct Iris quote'].includes(r.kind)).some(r=>r.status==='unavailable')||report.filter(r=>['deployment','fast allowance','direct Iris quote'].includes(r.kind)).length!==7)process.exitCode=1;
});
