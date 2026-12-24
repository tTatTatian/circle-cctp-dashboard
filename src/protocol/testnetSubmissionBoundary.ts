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
type Tx={from:string;to:string;input:Hex};
type Kind='approval-zero'|'approval'|'burn'|'mint';
type Hooks={reserveBurn?:(tx:Tx,requestedNonce:unknown)=>Promise<void>;attestation:(sourceHash:Hex)=>Promise<{message:Hex;attestation:Hex}>;reserveMint:(nonce:string)=>()=>void;record:(side:'sourceTx'|'destinationTx',hash:Hex)=>void;progress?:(message:string,hash?:string,chain?:number)=>void};
export function createTestnetSubmissionBoundary(raw:EIP1193Provider,review:{wallet:string;amount:bigint;speed:'FAST'|'SLOW'},hooks:Hooks){
 const wallet=getAddress(review.wallet);
 const expected:DirectUsdcExpected={wallet,recipient:wallet,amount:review.amount,sourceDomain:6,destinationDomain:0,burnToken:TESTNET_USDC,sourceMessenger:TESTNET_MESSENGER,destinationMessenger:TESTNET_MESSENGER,speed:review.speed};
 const read=quoteOnlyProvider(raw);
 const attempted=new Set<Kind>();
 let phase:'review'|'active'|'closed'='review',busy=false,uncertain=false,rejected=false,burnPossible=false;
 let burn:{tx:Tx;hash:Hex}|undefined;
 const send=raw.request.bind(raw) as (args:{method:string;params?:unknown})=>Promise<unknown>;
 const provider=Object.freeze({request:async(args:{method:string;params?:unknown})=>{
  if(args.method==='wallet_switchEthereumChain'){
   const p=Array.isArray(args.params)&&args.params.length===1?args.params[0]:null;
   if(phase==='closed'||busy||![84532,11155111].includes(Number(p?.chainId)))throw Error('Testnet chain switch prohibited');
   return send(args);
  }
  if(args.method!=='eth_sendTransaction')return Reflect.apply(read.request,read,[args]);
  if(phase!=='active'||busy||uncertain)throw Error('Wallet submission is not authorized or prior request is unresolved');
  busy=true;
  try{
   const p=Array.isArray(args.params)&&args.params.length===1?args.params[0]:null;
   if(!p||!equal(p.from,wallet)||typeof p.to!=='string'||typeof p.data!=='string'||!/^0x(?:[0-9a-fA-F]{2})+$/.test(p.data)||p.value!==undefined&&p.value!=='0x0'&&p.value!=='0x00')throw Error('Wallet transaction does not match reviewed testnet transfer');
   const tx:Tx={from:wallet,to:getAddress(p.to),input:p.data as Hex};
   const chain=Number(await send({method:'eth_chainId'}));
   if(![84532,11155111].includes(chain)||p.chainId!==undefined&&Number(p.chainId)!==chain)throw Error('Wallet chain differs from reviewed testnet route');
   let kind:Kind,nonce:string|undefined;
   if(chain===84532&&equal(tx.to,TESTNET_USDC)){
    const decoded=decodeFunctionData({abi:approvalAbi,data:tx.input});
    const [spender,amount]=decoded.args;
    if(!equal(spender,TESTNET_MESSENGER)||amount!==0n&&amount!==review.amount||decoded.functionName==='increaseAllowance'&&amount===0n||!equal(encodeFunctionData({abi:approvalAbi,functionName:decoded.functionName,args:decoded.args}),tx.input)||burnPossible)throw Error('Unreviewed USDC allowance');
    kind=amount===0n?'approval-zero':'approval';
    if(kind==='approval-zero'&&attempted.has('approval'))throw Error('Allowance reset after approval prohibited');
   }else if(chain===84532&&equal(tx.to,TESTNET_MESSENGER)){
    bindDirectUsdcCalldata(tx,expected);kind='burn';
   }else if(chain===11155111&&equal(tx.to,TESTNET_TRANSMITTER)&&burn){
    const decoded=decodeFunctionData({abi:testnetReceiveAbi,data:tx.input});
    const [message,attestation]=decoded.args;
    if(!equal(encodeFunctionData({abi:testnetReceiveAbi,args:decoded.args}),tx.input)||!/^0x(?:[0-9a-fA-F]{2})+$/.test(attestation))throw Error('Invalid mint calldata');
    const proof=bindDirectUsdcIntent(burn.tx,message,expected);
    const fresh=await hooks.attestation(burn.hash);
    if(!equal(fresh.message,message)||!equal(fresh.attestation,attestation))throw Error('Mint does not match fresh Circle attestation');
    nonce=proof.nonce;kind='mint';
   }else throw Error('Unsupported wallet transaction for reviewed testnet route');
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
