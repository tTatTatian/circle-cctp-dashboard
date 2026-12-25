import {pacedFetch} from './cctpxDestinationRpc';
import {serializeTransaction,createPublicClient,http,parseAbi,getAddress,pad,keccak256,encodeFunctionData,type Address,type Hex,type PublicClient} from 'viem';
import {documentedUsdcNetwork} from './usdcEvmNetworks';
import {selectRoute} from './routing';
import {directBurnAbi,forwardBurnAbi,usdcForwardHook,bindDirectUsdcCalldata,type DirectUsdcExpected,type UsdcDelivery} from './usdcV2Intent';
import {discoverUsdcProtocolFees} from './usdcFeeDiscovery';
type Network=ReturnType<typeof documentedUsdcNetwork>;
const messengerAbi=parseAbi(['function localMessageTransmitter() view returns (address)','function localMinter() view returns (address)','function messageBodyVersion() view returns (uint32)','function remoteTokenMessengers(uint32) view returns (bytes32)','function getMinFeeAmount(uint256) view returns (uint256)','function minFee() view returns (uint256)']);
const transmitterAbi=parseAbi(['function localDomain() view returns (uint32)','function version() view returns (uint32)','function paused() view returns (bool)','function signatureThreshold() view returns (uint256)','function getNumEnabledAttesters() view returns (uint256)']);
const minterAbi=parseAbi(['function localTokenMessenger() view returns (address)','function getLocalToken(uint32,bytes32) view returns (address)','function paused() view returns (bool)','function burnLimitsPerMessage(address) view returns (uint256)']);
const tokenAbi=parseAbi(['function decimals() view returns (uint8)','function paused() view returns (bool)','function balanceOf(address) view returns (uint256)','function allowance(address,address) view returns (uint256)']);
const gasOracle='0x420000000000000000000000000000000000000F' as const;
const gasOracleAbi=parseAbi(['function getL1Fee(bytes) view returns (uint256)','function getOperatorFee(uint256) view returns (uint256)']);
const slot='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const eq=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
const word=(address:string)=>pad(getAddress(address),{size:32});
const validHash=(x:unknown):x is Hex=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x);
const validCode=(x:Hex|undefined):x is Hex=>!!x&&/^0x(?:[0-9a-f]{2})+$/i.test(x);
const json=(x:unknown)=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v);
export function minimumFeeUnits(amount:bigint,bps:number){
 if(amount<=0n||!Number.isFinite(bps)||bps<0||bps>=10000||!/^\d+(?:\.\d{1,3})?$/.test(String(bps)))throw Error('Unsupported fee precision');
 const [whole,fraction='']=String(bps).split('.');
 const scaled=BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0'));
 return (amount*scaled+9_999_999n)/10_000_000n;
}
export function mainnetDirectBurnPlan(source:number,destination:number,wallet:string,amount:bigint,speed:'FAST'|'SLOW',maxFee:bigint,delivery:UsdcDelivery='manual'){
 const route=selectRoute('USDC',source,destination),src=documentedUsdcNetwork(source),dst=documentedUsdcNetwork(destination);
 if(route.protocol!=='CCTP_V2'||!['FAST','SLOW'].includes(speed)||speed==='FAST'&&!route.fast||amount<=0n||maxFee<0n||maxFee>=amount)throw Error('Unsupported direct burn plan');
 const account=getAddress(wallet);
 if(BigInt(account)===0n)throw Error('Zero wallet');
 const args=[amount,destination,word(account),src.token,word('0x0000000000000000000000000000000000000000'),maxFee,speed==='FAST'?1000:2000] as const;
 if(delivery!=='manual'&&delivery!=='forward')throw Error('Unsupported delivery');
 const data=delivery==='forward'?encodeFunctionData({abi:forwardBurnAbi,args:[...args,usdcForwardHook]}):encodeFunctionData({abi:directBurnAbi,args});
 const expected:DirectUsdcExpected={wallet:account,recipient:account,amount,sourceDomain:source,destinationDomain:destination,burnToken:src.token,sourceMessenger:src.tokenMessenger,destinationMessenger:dst.tokenMessenger,speed,...(delivery==='forward'?{delivery}: {})};
 const tx={from:account,to:src.tokenMessenger,input:data,value:0n};
 bindDirectUsdcCalldata(tx,expected);
 return {tx,expected};
}
async function fingerprint(peer:PublicClient,address:Address,blockNumber:bigint,proxy:boolean){
 const code=await peer.getBytecode({address,blockNumber});
 if(!validCode(code))throw Error('Missing contract code '+address);
 if(!proxy)return {address,hash:keccak256(code)};
 const raw=await peer.getStorageAt({address,slot,blockNumber});
 if(!raw||!/^0x0{24}[0-9a-f]{40}$/i.test(raw)||BigInt(raw)===0n)throw Error('Unresolved EIP-1967 implementation '+address);
 const implementation=getAddress('0x'+raw.slice(-40)),implCode=await peer.getBytecode({address:implementation,blockNumber});
 if(!validCode(implCode))throw Error('Missing implementation code');
 return {address,hash:keccak256(code),implementation,implementationHash:keccak256(implCode)};
}
export async function inspectV2Endpoint(peer:PublicClient,local:Network,remote:Network,blockNumber:bigint,amount:bigint){
 if(await peer.getChainId()!==local.chainId)throw Error('RPC chain mismatch');
 const [block,finalized]=await Promise.all([peer.getBlock({blockNumber}),peer.getBlock({blockTag:'finalized'})]);
 if(block.number!==blockNumber||!validHash(block.hash)||finalized.number<blockNumber)throw Error('Unfinalized or missing endpoint observation');
 const m={address:getAddress(local.tokenMessenger),abi:messengerAbi,blockNumber} as const,t={address:getAddress(local.messageTransmitter),abi:transmitterAbi,blockNumber} as const,n={address:getAddress(local.tokenMinter),abi:minterAbi,blockNumber} as const,u={address:local.token,abi:tokenAbi,blockNumber} as const;
 const [domain,version,body,transmitter,minter,remoteMessenger,localMessenger,localToken,decimals,transmitterPaused,minterPaused,tokenPaused,limit,minFee,threshold,attesterCount]=await Promise.all([
  peer.readContract({...t,functionName:'localDomain'}),peer.readContract({...t,functionName:'version'}),peer.readContract({...m,functionName:'messageBodyVersion'}),peer.readContract({...m,functionName:'localMessageTransmitter'}),peer.readContract({...m,functionName:'localMinter'}),peer.readContract({...m,functionName:'remoteTokenMessengers',args:[remote.domain]}),
  peer.readContract({...n,functionName:'localTokenMessenger'}),peer.readContract({...n,functionName:'getLocalToken',args:[remote.domain,word(remote.token)]}),peer.readContract({...u,functionName:'decimals'}),peer.readContract({...t,functionName:'paused'}),peer.readContract({...n,functionName:'paused'}),peer.readContract({...u,functionName:'paused'}),peer.readContract({...n,functionName:'burnLimitsPerMessage',args:[local.token]}),peer.readContract({...m,functionName:'getMinFeeAmount',args:[amount]}).catch(()=>null),peer.readContract({...t,functionName:'signatureThreshold'}),peer.readContract({...t,functionName:'getNumEnabledAttesters'})
 ]);
 if(domain!==local.domain||version!==1||body!==1||!eq(transmitter,local.messageTransmitter)||!eq(minter,local.tokenMinter)||!eq(remoteMessenger,word(remote.tokenMessenger))||!eq(localMessenger,local.tokenMessenger)||!eq(localToken,local.token)||decimals!==6||transmitterPaused||minterPaused||tokenPaused||limit<amount||minFee!==null&&minFee>=amount||threshold<1n||threshold>attesterCount||attesterCount>256n)throw Error('Endpoint configuration, pause state, token mapping or burn limit mismatch');
 const fingerprints=await Promise.all([fingerprint(peer,m.address,blockNumber,true),fingerprint(peer,t.address,blockNumber,true),fingerprint(peer,n.address,blockNumber,false),fingerprint(peer,u.address,blockNumber,false)]);
 if((await peer.getBlock({blockNumber})).hash!==block.hash)throw Error('Endpoint block changed');
 return {domain,chainId:local.chainId,blockNumber,blockHash:block.hash,remoteDomain:remote.domain,localToken,limit,minFee,threshold,attesterCount,fingerprints};
}
export function requireMatchingEndpoint<T>(observations:readonly T[]){
 if(observations.length!==2||json(observations[0])!==json(observations[1]))throw Error('Independent endpoint observations disagree');
 return observations[0];
}
function peers(network:Network){
 const urls=[...new Map(network.urls.map(url=>[new URL(url).hostname,url])).values()];
 if(urls.length<2)throw Error('Two separate public RPC endpoints required for '+network.chain);
 return urls.slice(0,3).map(url=>({url,client:createPublicClient({transport:http(url,{timeout:60000,retryCount:0,fetchFn:pacedFetch(url)})})}));
}
export function isPublicRpcUnavailable(error:unknown){
 const e=error as {shortMessage?:string;details?:string;message?:string};
 return /request timed out|request took too long|timeout|http request failed|rpc request failed|rate limit|429|503|fetch failed|network error/i.test([e?.shortMessage,e?.details,e?.message].filter(Boolean).join(' '));
}
async function endpointQuorum(local:Network,remote:Network,amount:bigint){
 const candidates=peers(local);
 const failures:string[]=[];
 const heads=await Promise.all(candidates.map(async row=>{
  try{const [chainId,head]=await Promise.all([row.client.getChainId(),row.client.getBlock({blockTag:'finalized'})]);if(chainId!==local.chainId)throw Error('RPC chain mismatch');return {...row,head};}
  catch(e){if(!isPublicRpcUnavailable(e))throw e;failures.push(new URL(row.url).hostname+': unavailable');return null;}
 }));
 const available=heads.filter(x=>x!==null);
 if(available.length<2)throw Error(local.chain+' fewer than two public RPCs: '+failures.join('; '));
 const blockNumber=available.reduce((min,row)=>row.head.number<min?row.head.number:min,available[0].head.number);
 const observations:Awaited<ReturnType<typeof inspectV2Endpoint>>[]=[];
 const clients:PublicClient[]=[];
 for(let i=0;i<available.length&&observations.length<2;i+=2){
  const pair=await Promise.all(available.slice(i,i+2).map(async row=>{
   try{return {client:row.client,observation:await inspectV2Endpoint(row.client,local,remote,blockNumber,amount)};}
   catch(e){if(!isPublicRpcUnavailable(e))throw e;failures.push(new URL(row.url).hostname+': unavailable');return null;}
  }));
  for(const row of pair)if(row){clients.push(row.client);observations.push(row.observation);}
 }
 if(observations.length<2)throw Error(local.chain+' independent RPC evidence unavailable: '+failures.join('; '));
 const observation=requireMatchingEndpoint(observations);
 return {observation,clients};
}
export async function inspectMainnetV2Route(source:number,destination:number,amount:bigint,wallet?:string){
 const route=selectRoute('USDC',source,destination);
 if(route.protocol!=='CCTP_V2'||amount<=1n)throw Error('Direct EVM V2 route and positive amount required');
 const src=documentedUsdcNetwork(source),dst=documentedUsdcNetwork(destination);
 const [s,d,fees]=await Promise.all([endpointQuorum(src,dst,amount),endpointQuorum(dst,src,amount),discoverUsdcProtocolFees(source,destination)]);
 const results=await Promise.all((['SLOW','FAST'] as const).map(async speed=>{
  const fee=speed==='SLOW'?fees.standard:fees.fast;
  if('unavailable' in fee)return {speed,unavailable:fee.unavailable};
  const estimated=minimumFeeUnits(amount,fee.minimumFeeBps);
  const onchainMinimum=s.observation.minFee;
  const maxFee=onchainMinimum!==null&&onchainMinimum>estimated?onchainMinimum:estimated;
  const feeEvidence=onchainMinimum===null?'On-chain fee getter unavailable; explicit Circle API quote only, exact wallet simulation required':'Circle API and on-chain fee floor compared';
  if(maxFee>=amount)return {speed,unavailable:'Minimum fee cannot fit amount'};
  if(!wallet)return {speed,minimumFeeBps:fee.minimumFeeBps,maxFee,feeEvidence,simulation:'Connect wallet separately to inspect balance and allowance'};
  const {tx}=mainnetDirectBurnPlan(source,destination,wallet,amount,speed,maxFee);
  const blockNumber=s.observation.blockNumber;
  const reads=await Promise.all(s.clients.map(async c=>{
   const [balance,allowance,gasBalance]=await Promise.all([c.readContract({address:src.token,abi:tokenAbi,functionName:'balanceOf',args:[tx.from],blockNumber}),c.readContract({address:src.token,abi:tokenAbi,functionName:'allowance',args:[tx.from,tx.to],blockNumber}),c.getBalance({address:tx.from,blockNumber})]);
   if(balance<amount||allowance<amount||gasBalance===0n)return {balance,allowance,gasBalance,simulation:'Insufficient balance, allowance or gas; approval not submitted'};
   const call=await c.call({account:tx.from,to:tx.to,data:tx.input,value:0n,blockNumber});
   if((await c.getBlock({blockNumber})).hash!==s.observation.blockHash)throw Error('Wallet simulation block changed');
   const gas=await c.estimateGas({account:tx.from,to:tx.to,data:tx.input,value:0n});
   const fees=await c.estimateFeesPerGas();
   const maxFeePerGas=fees.maxFeePerGas;
   if(maxFeePerGas===undefined||maxFeePerGas<=0n||gas<=0n)throw Error('Invalid gas fee estimate');
   const estimatedGasCost=gas*maxFeePerGas;
   // Base charges additional L1 data and potentially operator fees. Until an exact unsigned transaction envelope is available, do not assert total affordability.
   let additionalFeesUnresolved=source===6,l1Fee:bigint|undefined,operatorFee:bigint|undefined;
   if(source===6){try{const nonce=await c.getTransactionCount({address:tx.from,blockNumber});const envelope=serializeTransaction({type:'eip1559',chainId:src.chainId,nonce,to:tx.to,data:tx.input,value:0n,gas,maxFeePerGas,maxPriorityFeePerGas:fees.maxPriorityFeePerGas??0n});[l1Fee,operatorFee]=await Promise.all([c.readContract({address:gasOracle,abi:gasOracleAbi,functionName:'getL1Fee',args:[envelope],blockNumber}),c.readContract({address:gasOracle,abi:gasOracleAbi,functionName:'getOperatorFee',args:[gas],blockNumber})]);additionalFeesUnresolved=false;}catch{}}
   const estimatedTotalCost=estimatedGasCost+(l1Fee??0n)+(operatorFee??0n);
   return {balance,allowance,gasBalance,gas,maxFeePerGas,estimatedGasCost,additionalFeesUnresolved,l1Fee,operatorFee,estimatedTotalCost,gasAffordable:!additionalFeesUnresolved&&gasBalance>=estimatedTotalCost,callResult:call.data??'0x',simulation:'Exact burn gas estimate succeeded; not broadcast'};
  }));
  requireMatchingEndpoint(reads.map(read=>({balance:read.balance,allowance:read.allowance,gasBalance:read.gasBalance,callResult:'callResult' in read?read.callResult:null})));
  const gasAffordable=reads.every(read=>'gasAffordable' in read&&read.gasAffordable===true);
  return {speed,minimumFeeBps:fee.minimumFeeBps,maxFee,feeEvidence,blockNumber,reads,gasAffordable,executionAuthorized:false as const};
 }));
 return {source:s.observation,destination:d.observation,results,executionEnabled:false as const,warning:'Public RPC corroboration is not an audited fingerprint allowlist, historical settlement proof or transaction authorization'};
}
