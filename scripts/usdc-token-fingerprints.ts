import {createPublicClient,http,keccak256,toHex,getAddress,type Hex} from 'viem';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {pacedFetch} from '../src/protocol/cctpxDestinationRpc';
async function main(){
 for(const domain of [0,6]){
 const n=documentedUsdcNetwork(domain);
 const clients=[...new Map(n.urls.map(url=>[new URL(url).hostname,url])).values()].slice(0,2).map(url=>createPublicClient({transport:http(url,{timeout:60000,retryCount:0,fetchFn:pacedFetch(url)})}));
 if(clients.length!==2)throw Error('Two RPCs required');
 const heads=await Promise.all(clients.map(c=>c.getBlock({blockTag:'finalized'})));
 const blockNumber=heads[0].number<heads[1].number?heads[0].number:heads[1].number;
 const observations=await Promise.all(clients.map(async c=>{
 if(await c.getChainId()!==n.chainId)throw Error('Chain mismatch');
 const block=await c.getBlock({blockNumber});
 const proxyCode=await c.getBytecode({address:n.token,blockNumber});
 if(!proxyCode||proxyCode==='0x')throw Error('Missing token code');
 const slots=['0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',toHex(BigInt(keccak256(toHex('org.zeppelinos.proxy.implementation'))),{size:32})] as Hex[];
 const implementations=await Promise.all(slots.map(async slot=>{
 const word=await c.getStorageAt({address:n.token,slot,blockNumber});
 if(!word||BigInt(word)===0n)return null;
 if(!/^0x0{24}[0-9a-f]{40}$/i.test(word))throw Error('Invalid implementation word');
 const address=getAddress('0x'+word.slice(-40));
 const code=await c.getBytecode({address,blockNumber});
 if(!code||code==='0x')throw Error('Missing implementation code');
 return {slot,address,hash:keccak256(code)};
 }));
 if((await c.getBlock({blockNumber})).hash!==block.hash)throw Error('Canonical block changed');
 const library=domain===6?getAddress('0x2d943e25e1859ed786afe4afb2b42e14efac691e'):null;
 const libraryCode=library?await c.getBytecode({address:library,blockNumber}):null;
 const libraryHash=libraryCode&&libraryCode!=='0x'?keccak256(libraryCode):null;
 if(library&&libraryHash!=='0x150ffd179e8052572b1f2a18fa2f51c387038269a39d4284c83064aa1f41de3f')throw Error('SignatureChecker runtime mismatch');
 if((await c.getBlock({blockNumber})).hash!==block.hash)throw Error('Canonical block changed after library check');
 return {blockHash:block.hash,proxyHash:keccak256(proxyCode),implementations,library,libraryHash};
 }));
 if(JSON.stringify(observations[0])!==JSON.stringify(observations[1]))throw Error('RPC fingerprint disagreement');
 console.log(JSON.stringify({domain,chainId:n.chainId,token:n.token,blockNumber:blockNumber.toString(),...observations[0],identityAuthenticated:false}));
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
