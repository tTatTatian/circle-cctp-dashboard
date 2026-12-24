import {createPublicClient,http,fallback,parseAbi,keccak256} from 'viem';
import {usdcEvmDomains,documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {writeFileSync} from 'node:fs';
const decimalsAbi=parseAbi(['function decimals() view returns (uint8)']);
async function inspect(domain:number){
 const n=documentedUsdcNetwork(domain);
 const client=createPublicClient({transport:fallback(n.urls.map(url=>http(url,{timeout:6000,retryCount:0})),{retryCount:0})});
 const base={domain,chain:n.chain,chainId:n.chainId,authorization:false as const};
 try{
  if(await client.getChainId()!==n.chainId)throw Error('RPC chain mismatch');
  const block=await client.getBlock({blockTag:'finalized'});
  const [token,messenger,transmitter,decimals]=await Promise.all([
   client.getCode({address:n.token,blockNumber:block.number}),
   client.getCode({address:n.tokenMessenger,blockNumber:block.number}),
   client.getCode({address:n.messageTransmitter,blockNumber:block.number}),
   client.readContract({address:n.token,abi:decimalsAbi,functionName:'decimals',blockNumber:block.number})
  ]);
  if(!token||!messenger||!transmitter||[token,messenger,transmitter].some(code=>code==='0x')||decimals!==6)throw Error('Contract or six-decimal native USDC metadata unresolved');
  return {...base,status:'candidate',blockNumber:block.number.toString(),blockHash:block.hash,tokenHash:keccak256(token),messengerHash:keccak256(messenger),transmitterHash:keccak256(transmitter)};
 }catch(e){return {...base,status:'unresolved',reason:e instanceof Error?e.message.split('\n')[0].slice(0,200):'RPC observation unavailable'};}
}
async function main(){
 const results=[];
 for(let i=0;i<usdcEvmDomains.length;i+=5)results.push(...await Promise.all(usdcEvmDomains.slice(i,i+5).map(inspect)));
 writeFileSync('usdc-evm-network-evidence.json',JSON.stringify({authorization:false,results},null,2));
 console.log('EVM network candidate evidence:',JSON.stringify(results));
}
main().catch(e=>{console.error('Read-only USDC diagnostic unavailable',String(e));process.exitCode=1;});
