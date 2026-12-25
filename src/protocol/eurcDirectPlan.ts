import {encodeAbiParameters,parseAbiParameters,encodeFunctionData,getAddress,keccak256,parseAbi,zeroAddress,zeroHash,type Address,type Hex} from 'viem';
import {validateStablecoinAmount} from './bridgeKit';
import {cctpxServiceAddresses,cctpxTransferAbi,decodeCctpxDirectTransfer} from './cctpxDecoder';
import {decodeCctpxSignedQuote} from './cctpxSignedQuote';
import {inspectCctpxNativeFeePolicy} from './cctpxFeePolicy';
import {fetchMainnetEurcRegistry,mainnetEurcTokenId} from './cctpxRegistry';
import {matchEurcIntent,type EurcIntent} from './cctpxIntentBinding';

export type EurcDirectRequest=EurcIntent&{speed:'FAST'|'SLOW';delivery?:'forward'|'manual'};
type Registry=Awaited<ReturnType<typeof fetchMainnetEurcRegistry>>;
export type EurcBoundQuote={request:EurcDirectRequest;requestedAt:number;signedQuote:Hex;feeTotalAmount:string};
export type EurcPlannedCall={chainId:number;from:Address;to:Address;data:Hex;value:bigint};
const manager=getAddress('0x8c27579e24f9f19d96724e19fc059dacd1469e10');
const endpoints:Readonly<Record<number,{chainId:number;token:Address}>>={
 0:{chainId:1,token:getAddress('0x1abaea1f7c830bd89acc67ec4af516284b1bc33c')},
 6:{chainId:8453,token:getAddress('0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42')}
};
const approveAbi=parseAbi(['function approve(address spender,uint256 amount) returns (bool)']);
const uintMax=(1n<<256n)-1n;
function validateRequest(request:EurcDirectRequest){
 if(request.delivery!==undefined&&!['forward','manual'].includes(request.delivery))throw Error('Unsupported EURC delivery mode');
 if(![0,6].includes(request.source)||![0,6].includes(request.destination)||request.source===request.destination||!['FAST','SLOW'].includes(request.speed))throw Error('Unverified EURC mainnet route');
 const wallet=getAddress(request.wallet),recipient=getAddress(request.recipient),amount=validateStablecoinAmount(request.amount);
 if(wallet===zeroAddress||recipient!==wallet||amount>uintMax)throw Error('Only reviewed self-recipient EURC transfers are supported');
 return {wallet,recipient,amount};
}
function validateRegistry(request:EurcDirectRequest,registry:Registry){
 if(registry.tokenId!==mainnetEurcTokenId||registry.decimals!==6||registry.deployments.length!==2)throw Error('Wrong EURC registry identity');
 for(const domain of [request.source,request.destination]){
  const rows=registry.deployments.filter(d=>d.domainId===domain),d=rows[0];
  if(rows.length!==1||!d||d.enabled!==true||d.decimals!==6||d.tokenId!==mainnetEurcTokenId||getAddress(d.tokenAddress)!==endpoints[domain].token||getAddress(d.tokenManagerAddress)!==manager)throw Error('EURC deployment mismatch');
 }
}
export function directEurcQuoteRequest(request:EurcDirectRequest){
 const {amount,recipient}=validateRequest(request);
 const forward={type:'FORWARD',params:{msgType:'TransferMessage',destinationAddress:recipient}};
 return {url:'https://iris-api.circle.com/v2/quote/cctpx/'+mainnetEurcTokenId+'/'+request.source+'/'+request.destination,body:{amount:amount.toString(),feeToken:zeroAddress,requests:[...(request.speed==='FAST'?[{type:'PRE_FINALITY'}]:[]),...(request.delivery==='manual'?[]:[forward])]}};
}
function parseQuoteResponse(raw:unknown){
 if(!raw||typeof raw!=='object')throw Error('Invalid EURC fee quote');
 const {signedQuote,feeTotalAmount}=raw as Record<string,unknown>;
 if(typeof signedQuote!=='string'||!/^0x(?:[0-9a-f]{2})+$/i.test(signedQuote)||typeof feeTotalAmount!=='string'||!/^\d{1,78}$/.test(feeTotalAmount)||BigInt(feeTotalAmount)>uintMax)throw Error('Invalid EURC quote fields');
 return {signedQuote:signedQuote as Hex,feeTotalAmount};
}
export function buildEurcSourcePlan(request:EurcDirectRequest,registry:Registry,quote:EurcBoundQuote,maxProtocolFeeWei:bigint,now=Date.now()){
 const {wallet,recipient,amount}=validateRequest(request),q=validateRequest(quote.request);
 validateRegistry(request,registry);
 if(q.wallet!==wallet||q.recipient!==recipient||q.amount!==amount||quote.request.source!==request.source||quote.request.destination!==request.destination||quote.request.speed!==request.speed||(quote.request.delivery??'forward')!==(request.delivery??'forward'))throw Error('EURC quote intent mismatch');
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(quote.requestedAt)||quote.requestedAt>now||now-quote.requestedAt>120000)throw Error('EURC quote requires fresh review');
 const parsed=parseQuoteResponse(quote);
 const decodedQuote=decodeCctpxSignedQuote(parsed.signedQuote);
 const allowed=[...(request.delivery==='manual'?[]:['FORWARD']),...(request.speed==='FAST'?['PRE_FINALITY']:[]),'PROTOCOL'];
 if(decodedQuote.items.length!==allowed.length||allowed.some(type=>!decodedQuote.items.some(i=>i.quoteType===type))||decodedQuote.feeToken.toLowerCase()!==zeroAddress)throw Error('Unsupported CCTPx quote items or fee currency');
 // Verified FeeUtils.sol: FORWARD binds recipient, domain, no caller/hook;
 // PROTOCOL binds the exact registered token ID. See evidence run 51793094999.
 const hashArgs=(args:string[])=>keccak256(encodeAbiParameters(parseAbiParameters('string[]'),[args]));
 const forwardHash=hashArgs([String(request.destination),'TransferMessage',zeroHash,'false','',recipient.toLowerCase()]);
 const protocolHash=hashArgs([mainnetEurcTokenId.toLowerCase()]);
 if((request.delivery!=='manual'&&decodedQuote.items.find(i=>i.quoteType==='FORWARD')?.quoteArgsHash.toLowerCase()!==forwardHash)||decodedQuote.items.find(i=>i.quoteType==='PROTOCOL')?.quoteArgsHash.toLowerCase()!==protocolHash)throw Error('EURC signed quote fee arguments mismatch');
 const fee=BigInt(parsed.feeTotalAmount);
 if(maxProtocolFeeWei<0n||maxProtocolFeeWei>uintMax||fee>maxProtocolFeeWei||decodedQuote.items.reduce((sum,i)=>sum+i.amount,0n)!==fee)throw Error('EURC fee exceeds reviewed cap or quoted total differs');
 const service=getAddress(cctpxServiceAddresses.mainnet),source=endpoints[request.source];
 const transfer:EurcPlannedCall={chainId:source.chainId,from:wallet,to:service,value:fee,data:encodeFunctionData({abi:cctpxTransferAbi,functionName:'crossChainTransfer',args:[mainnetEurcTokenId,amount,request.destination,recipient,zeroHash,request.speed==='FAST'?1000:2000,{signedQuote:parsed.signedQuote,refundAddress:wallet},false,'0x']})};
 const decoded=decodeCctpxDirectTransfer({from:wallet,to:service,input:transfer.data},'mainnet',request.source);
 if(!matchEurcIntent(request,decoded,registry))throw Error('EURC source calldata mismatch');
 const feePolicy=inspectCctpxNativeFeePolicy(decoded);
 const approval:EurcPlannedCall={chainId:source.chainId,from:wallet,to:source.token,value:0n,data:encodeFunctionData({abi:approveAbi,functionName:'approve',args:[manager,amount]})};
 // Fee quote bytes are bound to this plan. Signature, expiry flags, onchain manager and gas still need verification.
 return {approval,transfer,amount,manager,nativeFeeWei:fee,feeItems:decodedQuote.items.map(({quoteType,amount})=>({quoteType,amount})),nativePreFinalityFeeWei:feePolicy.nativePreFinalityFee,quoteExpiryRaw:decodedQuote.expiry,quoteHash:keccak256(parsed.signedQuote),quoteSignatureVerified:false as const,forwardArgsVerified:true as const,executionAuthorized:false as const};
}
export async function quoteEurcDirect(request:EurcDirectRequest,maxProtocolFeeWei?:bigint){
 const snapshot={...request};
 const {url,body}=directEurcQuoteRequest(snapshot);
 const registry=await fetchMainnetEurcRegistry(snapshot.source,snapshot.destination);
 validateRegistry(snapshot,registry);
 const requestedAt=Date.now();
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Circle EURC direct quote unavailable ('+response.status+')');
 const quote:EurcBoundQuote={request:snapshot,requestedAt,...parseQuoteResponse(await response.json())};
 return {quote,plan:buildEurcSourcePlan(snapshot,registry,quote,maxProtocolFeeWei??BigInt(quote.feeTotalAmount))};
}
export function assertExactEurcPlannedCall(expected:EurcPlannedCall,actual:EurcPlannedCall){
 if(actual.chainId!==expected.chainId||getAddress(actual.from)!==expected.from||getAddress(actual.to)!==expected.to||actual.data.toLowerCase()!==expected.data.toLowerCase()||actual.value!==expected.value)throw Error('EURC wallet call differs from reviewed plan');
}
// This module performs no signing or broadcasting and is not an execution grant.
