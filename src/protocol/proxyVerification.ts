import {getAddress,keccak256,type Address,type Hex,type PublicClient} from 'viem';
const slot='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
export async function verifyProxy(client:PublicClient,chainId:number,proxy:Address,expected:{implementation:Address;proxyHash:Hex;implementationHash:Hex},atBlock?:bigint){
 if(await client.getChainId()!==chainId)throw new Error('RPC chain mismatch');
 const block=await client.getBlock(atBlock===undefined?{blockTag:'latest'}:{blockNumber:atBlock});
 const blockNumber=block.number;
 const raw=await client.getStorageAt({address:proxy,slot,blockNumber});
 if(!raw||!/^0x0{24}[0-9a-fA-F]{40}$/.test(raw))throw new Error('Unsupported proxy storage');
 const implementation=getAddress('0x'+raw.slice(-40));
 if(BigInt(implementation)===0n||implementation!==getAddress(expected.implementation))throw new Error('Unexpected implementation');
 for(const [address,hash] of [[proxy,expected.proxyHash],[implementation,expected.implementationHash]] as const){
 const code=await client.getBytecode({address,blockNumber});
 if(!code||code==='0x'||keccak256(code).toLowerCase()!==hash.toLowerCase())throw new Error('Unexpected bytecode fingerprint');
 }
 if((await client.getBlock({blockNumber})).hash!==block.hash)throw new Error('Noncanonical proxy fingerprint observation');
 return {implementation,blockNumber,blockHash:block.hash};
}
// Only EIP-1967 proxies with independently audited fingerprints are supported.
