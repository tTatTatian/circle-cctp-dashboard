import {decodeFunctionData,encodeFunctionData,getAddress,parseAbi,type Hex,type EIP1193Provider} from 'viem';
import {bindDirectUsdcCalldata,bindDirectUsdcIntent,type DirectUsdcExpected} from './usdcV2Intent';
import {quoteOnlyProvider} from './quoteOnlyProvider';
export const TESTNET_USDC='0x036CbD53842c5426634e7929541eC2318f3dCF7e';
export const TESTNET_MESSENGER='0x8745D906D67C346E5eb1aEEED38Eb87F34DF0C0A';
export const TESTNET_TRANSMITTER='0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275';
const approvalAbi=parseAbi(['function approve(address spender,uint256 amount) returns (bool)','function increaseAllowance(address spender,uint256 increment) returns (bool)']);
export const testnetReceiveAbi=parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']);
const equal=(x:unknown,y:string)=>typeof x==='string'&&x.toLowerCase()===y.toLowerCase();
const hash=(x:unknown):x is Hex=>typeof x==='string'&&/^0x[0-9a-fA-F]{64}$/.test(x);
export type ReviewedV2Tx={from:string;to:string;input:Hex};
type Kind='approval-zero'|'approval'|'burn'|'mint';
export type V2SubmissionHooks={reserveBurn?:(tx:ReviewedV2Tx,requestedNonce:unknown)=>Promise<void>;attestation:(sourceHash:Hex)=>Promise<{message:Hex;attestation:Hex}>;reserveMint:(nonce:string)=>()=>void;record:(side:'sourceTx'|'destinationTx',hash:Hex)=>void;progress?:(message:string,hash?:string,chain?:number)=>void;verifyMint?:(tx:ReviewedV2Tx,sourceHash:Hex,message:Hex,attestation:Hex,nonce:string)=>Promise<void>};
export function createReviewedV2SubmissionBoundary(raw:EIP1193Provider,expected:DirectUsdcExpected,network:{sourceChain:number;destinationChain:number;destinationTransmitter:string;maxFeeCap?:bigint;allowIncreaseAllowance?:boolean},hooks:V2SubmissionHooks){
 const wallet=getAddress(expected.wallet),{sourceChain,destinationChain,destinationTransmitter,maxFeeCap}=network;
 if(sourceChain===destinationChain||expected.sourceDomain===expected.destinationDomain||expected.amount<=0n||maxFeeCap!==undefined&&(maxFeeCap<0n||maxFeeCap>=expected.amount))throw Error('Invalid reviewed V2 route');
 const read=quoteOnlyProvider(raw);
 const attempted=new Set<Kind>();
 let phase:'review'|'active'|'closed'='review',busy=false,uncertain=false,rejected=false,burnPossible=false;
 let burn:{tx:ReviewedV2Tx;hash:Hex}|undefined;
 const send=raw.request.bind(raw) as (args:{method:string;params?:unknown})=>Promise<unknown>;
 const provider=Object.freeze({request:async(args:{method:string;params?:unknown})=>{
  if(args.method==='wallet_switchEthereumChain'){
   const p=Array.isArray(args.params)&&args.params.length===1?args.params[0]:null;
   if(phase==='closed'||busy||![sourceChain,destinationChain].includes(Number(p?.chainId)))throw Error('Unreviewed chain switch prohibited');
   return send(args);
  }
  if(args.method!=='eth_sendTransaction')return Reflect.apply(read.request,read,[args]);
  if(phase!=='active'||busy||uncertain)throw Error('Wallet submission is not authorized or prior request is unresolved');
  busy=true;
  try{
   const p=Array.isArray(args.params)&&args.params.length===1?args.params[0]:null;
   if(!p||!equal(p.from,wallet)||typeof p.to!=='string'||typeof p.data!=='string'||!/^0x(?:[0-9a-fA-F]{2})+$/.test(p.data)||p.value!==undefined&&p.value!=='0x0'&&p.value!=='0x00')throw Error('Wallet transaction does not match reviewed V2 transfer');
   if(Object.keys(p).some(k=>!['from','to','data','value','gas','gasPrice','maxFeePerGas','maxPriorityFeePerGas','nonce','chainId','type','accessList'].includes(k))||p.type!==undefined&&!['0x0','0x1','0x2'].includes(p.type))throw Error('Unsupported transaction envelope');
   const tx:ReviewedV2Tx={from:wallet,to:getAddress(p.to),input:p.data as Hex};
   const chain=Number(await send({method:'eth_chainId'}));
   if(![sourceChain,destinationChain].includes(chain)||p.chainId!==undefined&&Number(p.chainId)!==chain)throw Error('Wallet chain differs from reviewed V2 route');
   let kind:Kind,nonce:string|undefined;
   if(chain===sourceChain&&equal(tx.to,expected.burnToken)){
    const decoded=decodeFunctionData({abi:approvalAbi,data:tx.input});
    const [spender,amount]=decoded.args;
    if(network.allowIncreaseAllowance===false&&decoded.functionName==='increaseAllowance'||!equal(spender,expected.sourceMessenger)||amount!==0n&&amount!==expected.amount||decoded.functionName==='increaseAllowance'&&amount===0n||!equal(encodeFunctionData({abi:approvalAbi,functionName:decoded.functionName,args:decoded.args}),tx.input)||burnPossible)throw Error('Unreviewed USDC allowance');
    kind=amount===0n?'approval-zero':'approval';
    if(kind==='approval-zero'&&attempted.has('approval'))throw Error('Allowance reset after approval prohibited');
   }else if(chain===sourceChain&&equal(tx.to,expected.sourceMessenger)){
    const bound=bindDirectUsdcCalldata(tx,expected);if(maxFeeCap!==undefined&&bound.maxFee>maxFeeCap)throw Error('Burn exceeds reviewed protocol fee cap');kind='burn';
   }else if(chain===destinationChain&&equal(tx.to,destinationTransmitter)&&burn){
    const decoded=decodeFunctionData({abi:testnetReceiveAbi,data:tx.input});
    const [message,attestation]=decoded.args;
    if(!equal(encodeFunctionData({abi:testnetReceiveAbi,args:decoded.args}),tx.input)||!/^0x(?:[0-9a-fA-F]{2})+$/.test(attestation))throw Error('Invalid mint calldata');
    const proof=bindDirectUsdcIntent(burn.tx,message,expected);
    const fresh=await hooks.attestation(burn.hash);
    if(!equal(fresh.message,message)||!equal(fresh.attestation,attestation))throw Error('Mint does not match fresh Circle attestation');
    await hooks.verifyMint?.(tx,burn.hash,message,attestation,proof.nonce);nonce=proof.nonce;kind='mint';
   }else throw Error('Unsupported wallet transaction for reviewed V2 route');
   if(attempted.has(kind))throw Error('Repeated wallet submission prohibited');
   const accounts=await send({method:'eth_accounts'});
   if(!Array.isArray(accounts)||!equal(accounts[0],wallet)||Number(await send({method:'eth_chainId'}))!==chain||phase!=='active')throw Error('Wallet or chain changed before submission');
   if(kind==='burn'&&hooks.reserveBurn){
    await hooks.reserveBurn(tx,p.nonce);
    const current=await send({method:'eth_accounts'});
    if(!Array.isArray(current)||!equal(current[0],wallet)||Number(await send({method:'eth_chainId'}))!==chain||phase!=='active')throw Error('Wallet or chain changed after burn reservation');
   }
   const release=nonce?hooks.reserveMint(nonce):undefined;
   attempted.add(kind);
   if(kind==='burn')burnPossible=true;
   hooks.progress?.('Awaiting wallet transaction approval…');
   let result:unknown;
   try{result=await send(args);}catch(e){
    if(e&&typeof e==='object'&&'code' in e&&e.code===4001){rejected=true;if(kind==='burn')burnPossible=false;release?.();}
    else uncertain=true;
    throw e;
   }
   if(!hash(result)){uncertain=true;throw Error('Wallet response missing a valid transaction hash; inspect history');}
   try{
    if(kind==='burn'){hooks.record('sourceTx',result);burn={tx,hash:result};}
    if(kind==='mint')hooks.record('destinationTx',result);
   }catch(e){uncertain=true;throw e;}
   hooks.progress?.('Transaction broadcast',result,chain);
   return result;
  }finally{busy=false;}
 }}) as EIP1193Provider;
 return {provider,activate(){if(phase!=='review')throw Error('Wallet boundary already used');phase='active';},close(){phase='closed';},canCancel(){return rejected&&!burnPossible&&!uncertain&&!busy;},closedWithoutBurn(){return phase==='closed'&&!burnPossible&&!uncertain&&!busy;}};
}

export function createTestnetSubmissionBoundary(raw:EIP1193Provider,review:{wallet:string;amount:bigint;speed:'FAST'|'SLOW'},hooks:V2SubmissionHooks){
 const wallet=getAddress(review.wallet);
 const expected:DirectUsdcExpected={wallet,recipient:wallet,amount:review.amount,sourceDomain:6,destinationDomain:0,burnToken:TESTNET_USDC,sourceMessenger:TESTNET_MESSENGER,destinationMessenger:TESTNET_MESSENGER,speed:review.speed};
 return createReviewedV2SubmissionBoundary(raw,expected,{sourceChain:84532,destinationChain:11155111,destinationTransmitter:TESTNET_TRANSMITTER},hooks);
}
