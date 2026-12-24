import {createPublicClient,http,parseAbi,getAddress,keccak256} from 'viem';
import {inspectMainnetV2Route} from '../src/protocol/mainnetV2Preflight';
import {documentedUsdcNetwork,usdcEvmDomains} from '../src/protocol/usdcEvmNetworks';
import {usdcV2Domains} from '../src/protocol/registry';
import {verifiedMainnetCapabilities} from '../src/protocol/executionCapabilities';
async function main(){
 const rawWallet=process.env.CCTP_PREFLIGHT_WALLET;
 const wallet=rawWallet?getAddress(rawWallet):undefined;
 if(wallet&&BigInt(wallet)===0n)throw Error('Zero diagnostic wallet');
 const diagnosticAbi=parseAbi(['function getMinFeeAmount(uint256) view returns (uint256)','function minFee() view returns (uint256)','function messageBodyVersion() view returns (uint32)']);
 const feeMethods=await Promise.all([0,6].map(async domain=>{
  const n=documentedUsdcNetwork(domain);
  const observations=await Promise.all(n.urls.slice(0,2).map(async url=>{
   const client=createPublicClient({transport:http(url,{timeout:10000,retryCount:0})});
   try{
    if(await client.getChainId()!==n.chainId)throw Error('wrong chain');
    const block=await client.getBlock({blockTag:'finalized'}),address=getAddress(n.tokenMessenger);
    const code=await client.getBytecode({address,blockNumber:block.number});
    const values=await Promise.all((['getMinFeeAmount','minFee','messageBodyVersion'] as const).map(async name=>{
     try{const value=name==='getMinFeeAmount'?await client.readContract({address,abi:diagnosticAbi,functionName:name,args:[1000000n],blockNumber:block.number}):await client.readContract({address,abi:diagnosticAbi,functionName:name,blockNumber:block.number});return {name,value};}
     catch(e){return {name,unavailable:e instanceof Error?e.message.split('\n')[0]:String(e)};}
    }));
    return {host:new URL(url).hostname,blockNumber:block.number,blockHash:block.hash,codeHash:code?keccak256(code):null,values};
   }catch(e){return {host:new URL(url).hostname,unavailable:e instanceof Error?e.message.split('\n')[0]:String(e)};}
  }));
  return {domain,observations};
 }));
 const results=[];
 for(const [source,destination] of [[6,0],[0,6]]){
  try{results.push({source,destination,report:await inspectMainnetV2Route(source,destination,1000000n,wallet),releaseAuthorized:false});}
  catch(e){results.push({source,destination,blocked:e instanceof Error?e.message.split('\n')[0]:String(e),releaseAuthorized:false});}
 }
 const domains=usdcV2Domains.map(n=>({domain:n.domain,name:n.name,adapter:usdcEvmDomains.some(d=>d===n.domain)?'EVM V2 candidate':'Non-EVM-specific adapter verification required',publicEndpoints:usdcEvmDomains.some(d=>d===n.domain)?documentedUsdcNetwork(n.domain).urls.length:0}));
 console.log(JSON.stringify({version:1,walletSimulationRequested:!!wallet,results,feeMethods,domains,legacyNoble:'Outbound V1 only; dedicated adapter and legacy destination mint verification required',eurc:'Separate CCTPx authenticated recovery and registry proof required',releaseCapabilities:verifiedMainnetCapabilities.length},(_,v)=>typeof v==='bigint'?v.toString():v,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
