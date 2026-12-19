import {getAddress,keccak256,parseAbi,type Address,type Hex,type PublicClient} from 'viem';
import {verifyProxy} from './proxyVerification';
import {cctpxServiceAddresses} from './cctpxDecoder';
import {documentedMainnetContracts} from './trustedContracts';
import {mainnetEurcTokenId} from './cctpxRegistry';
type Fingerprint={implementation:Address;proxyHash:Hex;implementationHash:Hex};
type RouteIdentity={chainId:number;service:Fingerprint;transmitter:Fingerprint;managerHash:Hex;managerImplementation:Address;managerImplementationHash:Hex};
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
 const resolved=await client.readContract({address:service,abi:parseAbi(['function resolveTokenManager(bytes32) view returns (address)']),functionName:'resolveTokenManager',args:[mainnetEurcTokenId],blockNumber});
 if(getAddress(resolved)!==manager)throw new Error('Unexpected token manager');
 const implementation=await client.readContract({address:manager,abi:parseAbi(['function implementation() view returns (address)']),functionName:'implementation',blockNumber});
 if(getAddress(implementation)!==getAddress(expected.managerImplementation))throw new Error('Unexpected manager implementation');
 for(const [address,hash] of [[manager,expected.managerHash],[implementation,expected.managerImplementationHash]] as const){
 const code=await client.getBytecode({address,blockNumber});
 if(!code||code==='0x'||keccak256(code).toLowerCase()!==hash.toLowerCase())throw new Error('Unexpected manager fingerprint');
 }
 if((await client.getBlock({blockNumber})).hash!==block.hash||s.blockHash!==block.hash||t.blockHash!==block.hash)throw new Error('Contract identity observations not at same canonical block');
 return {domain,blockNumber,blockHash:block.hash,identityVerified:true as const};
}
