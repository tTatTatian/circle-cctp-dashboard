import {getAddress,keccak256,type Address,type Hex,type PublicClient} from 'viem';
import {documentedUsdcNetwork} from './usdcEvmNetworks';
const slot='0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3';
type Fingerprint={implementation:Address;proxyHash:Hex;implementationHash:Hex};
// Release-reviewed provenance only; observed RPC fingerprints are not authorization.
const authenticated:Readonly<Partial<Record<number,Fingerprint>>>=Object.freeze({});
export async function verifyNativeUsdcIdentity(client:PublicClient,domain:number,blockNumber:bigint){
 const expected=authenticated[domain];
 if(!expected)throw Error('Native USDC deployment provenance not authenticated');
 const network=documentedUsdcNetwork(domain);
 if(await client.getChainId()!==network.chainId)throw Error('Token RPC chain mismatch');
 const block=await client.getBlock({blockNumber});
 const finalized=await client.getBlock({blockTag:'finalized'});
 if(blockNumber>finalized.number)throw Error('Token identity block not finalized');
 const word=await client.getStorageAt({address:network.token,slot,blockNumber});
 if(!word||!/^0x0{24}[0-9a-f]{40}$/i.test(word)||getAddress('0x'+word.slice(-40))!==getAddress(expected.implementation))throw Error('Unexpected USDC implementation');
 for(const [address,hash] of [[network.token,expected.proxyHash],[expected.implementation,expected.implementationHash]] as const){
 const code=await client.getBytecode({address,blockNumber});
 if(!code||code==='0x'||keccak256(code).toLowerCase()!==hash.toLowerCase())throw Error('Unexpected USDC runtime fingerprint');
 }
 if(domain===6){
 const library=getAddress('0x2d943e25e1859ed786afe4afb2b42e14efac691e');
 const code=await client.getBytecode({address:library,blockNumber});
 if(!code||code==='0x'||keccak256(code)!=='0x150ffd179e8052572b1f2a18fa2f51c387038269a39d4284c83064aa1f41de3f')throw Error('Unexpected Base USDC linked library fingerprint');
 }
 if((await client.getBlock({blockNumber})).hash!==block.hash)throw Error('Token identity block changed');
 return {domain,token:network.token,blockNumber,blockHash:block.hash,identityVerified:true as const};
}
