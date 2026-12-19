import {getAddress,keccak256,parseAbi,type Address,type Hex,type PublicClient} from 'viem';
import {verifyProxy} from './proxyVerification';
import {cctpxServiceAddresses} from './cctpxDecoder';
import {documentedMainnetContracts} from './trustedContracts';
import {mainnetEurcTokenId} from './cctpxRegistry';
type Fingerprint={implementation:Address;proxyHash:Hex;implementationHash:Hex};
type RouteIdentity={chainId:number;service:Fingerprint;transmitter:Fingerprint;managerHash:Hex;managerImplementation:Address;managerImplementationHash:Hex;fee:Fingerprint;delegates:readonly {address:Address;hash:Hex}[]};
// Populate only after independent deployment provenance review.
const authenticated:Readonly<Partial<Record<number,RouteIdentity>>>=Object.freeze({});
export async function verifyCctpxContractIdentity(client:PublicClient,domain:number){
 const expected=authenticated[domain];
 if(!expected)throw new Error('No authenticated CCTPx deployment fingerprints');
 const service=getAddress(cctpxServiceAddresses.mainnet);
 const transmitter=documentedMainnetContracts(domain).messageTransmitter;
 const manager=getAddress('0x8c27579e24f9f19d96724e19fc059dacd1469e10');
 const block=await client.getBlock({blockTag:'latest'});
 const blockNumber=block.number;
 const s=await verifyProxy(client,expected.chainId,service,expected.service,blockNumber);
 const t=await verifyProxy(client,expected.chainId,transmitter,expected.transmitter,blockNumber);
 const fee=await verifyProxy(client,expected.chainId,getAddress('0x88e0fee76fe71f467009dfddcfa759ddc6b1a575'),expected.fee,blockNumber);
 if(expected.delegates.length!==2||new Set(expected.delegates.map(d=>getAddress(d.address))).size!==2)throw new Error('Incomplete delegate fingerprints');
 for(const d of expected.delegates){
 const code=await client.getBytecode({address:d.address,blockNumber});
 if(!code||code==='0x'||keccak256(code).toLowerCase()!==d.hash.toLowerCase())throw new Error('Unexpected delegate fingerprint');
 }
 const resolved=await client.readContract({address:service,abi:parseAbi(['function resolveTokenManager(bytes32) view returns (address)']),functionName:'resolveTokenManager',args:[mainnetEurcTokenId],blockNumber});
 if(getAddress(resolved)!==manager)throw new Error('Unexpected token manager');
 const implementation=await client.readContract({address:manager,abi:parseAbi(['function implementation() view returns (address)']),functionName:'implementation',blockNumber});
 const beacon=await client.readContract({address:manager,abi:parseAbi(['function SERVICE() view returns (address)']),functionName:'SERVICE',blockNumber});
 if(getAddress(beacon)!==service)throw new Error('Unexpected manager beacon');
 const pin=await client.getStorageAt({address:manager,slot:'0x34479c2c8e653bbc1e0ab743fa96b8a07bc0e89422b0704bfee04a4d01248478',blockNumber});
 if(!pin||!/^0x0{24}[0-9a-fA-F]{40}$/.test(pin))throw new Error('Invalid manager pin');
 const pinned=getAddress('0x'+pin.slice(-40));
 const pinnedCode=BigInt(pin)!==0n?await client.getBytecode({address:pinned,blockNumber}):undefined;
 const active=pinnedCode&&pinnedCode!=='0x'?pinned:await client.readContract({address:service,abi:parseAbi(['function tokenManagerImplementation() view returns (address)']),functionName:'tokenManagerImplementation',blockNumber});
 if(getAddress(active)!==getAddress(implementation))throw new Error('Manager resolution mismatch');
 if(getAddress(implementation)!==getAddress(expected.managerImplementation))throw new Error('Unexpected manager implementation');
 for(const [address,hash] of [[manager,expected.managerHash],[implementation,expected.managerImplementationHash]] as const){
 const code=await client.getBytecode({address,blockNumber});
 if(!code||code==='0x'||keccak256(code).toLowerCase()!==hash.toLowerCase())throw new Error('Unexpected manager fingerprint');
 }
 if((await client.getBlock({blockNumber})).hash!==block.hash||s.blockHash!==block.hash||t.blockHash!==block.hash||fee.blockHash!==block.hash)throw new Error('Contract identity observations not at same canonical block');
 return {domain,blockNumber,blockHash:block.hash,identityVerified:true as const};
}
