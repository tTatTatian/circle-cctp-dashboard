import {getAddress,keccak256,parseAbi,type Address,type Hex,type PublicClient} from 'viem';
import {verifyProxy} from './proxyVerification';
import {cctpxServiceAddresses} from './cctpxDecoder';
import {documentedMainnetContracts} from './trustedContracts';
import {mainnetEurcTokenId} from './cctpxRegistry';
type Fingerprint={implementation:Address;proxyHash:Hex;implementationHash:Hex};
type RouteIdentity={chainId:number;service:Fingerprint;transmitter:Fingerprint;managerHash:Hex;managerImplementation:Address;managerImplementationHash:Hex;fee:Fingerprint;delegates:readonly {address:Address;hash:Hex}[]};
// Populate only after independent deployment provenance review.
const authenticated:Readonly<Partial<Record<number,RouteIdentity>>>=Object.freeze({
  "0": {
    "chainId": 1,
    "service": {
      "implementation": "0x0931dC7Af6d6b113C93016a59f3016E3405848Cd",
      "proxyHash": "0xa8614688484545f373f168e374e4c8a1a8b2c07f02979615ad3968198841a08a",
      "implementationHash": "0xe3dbc0d41183fc513310edabea44392ec2256e2d64976641c9f6fbec65ce0c7c"
    },
    "transmitter": {
      "implementation": "0xa30C41865729C248067704d4DB9F38385Cbe1186",
      "proxyHash": "0xd2c8d48075d832fb7d07f6db5545a1bee37fdf886325c441a8dd1cef4c9dae99",
      "implementationHash": "0x297080a27a2eac52d1be79af05bfa640a70b9dbc80f68fbb9e8db530e44924fd"
    },
    "managerHash": "0x77c8b525323b7f3f4980ee57e1a5871c977a9370e4afd004d484c13bdbc1ca8f",
    "managerImplementation": "0xA2759fd6826cBeECEEA32B76006D55f5dec9CaE9",
    "managerImplementationHash": "0x0c76c90c4f7054332e7f83258409ff5a90c1ad55e9e0a04a173cccd5d3fa8a41",
    "fee": {
      "implementation": "0x3efBD12C6BE0F0603f144b86097922230AF89157",
      "proxyHash": "0x20386d36f0d7dae78e38a41102bc18e0c15f9ecb9c5eccee9d1f5a1a899fd56d",
      "implementationHash": "0x3630cd71e56d1d9b46384bfc82920029f437c3cab556682606d9dd80b0b36729"
    },
    "delegates": [
      {
        "address": "0x0becFbF6E562f5ecDFc535d1Dd279e7714cd3e85",
        "hash": "0x355266d442b7b4a0ac61b8f974802eb728045653bc2251124639d4e47a0a5de6"
      },
      {
        "address": "0x57d9273aA918a71a6DCDffb405467f5EDe79e76e",
        "hash": "0x883c467fe6cd97d2a2fa9ae159866aa9958fb895ed703a5485b5ca8109e89ad4"
      }
    ]
  },
  "6": {
    "chainId": 8453,
    "service": {
      "implementation": "0x0931dC7Af6d6b113C93016a59f3016E3405848Cd",
      "proxyHash": "0xa8614688484545f373f168e374e4c8a1a8b2c07f02979615ad3968198841a08a",
      "implementationHash": "0x2cc9e0918e8eed6adb8cd9af457fb7fa4fd5c2a4b55c08dfdef65c2040be1331"
    },
    "transmitter": {
      "implementation": "0x7Db629f6Acc20Be49a0A7565c21CC178E9Ac21e3",
      "proxyHash": "0xd2c8d48075d832fb7d07f6db5545a1bee37fdf886325c441a8dd1cef4c9dae99",
      "implementationHash": "0x1c103738027742a17d3758356fc53deff294f9ac593189e104542e781c6f04a5"
    },
    "managerHash": "0x77c8b525323b7f3f4980ee57e1a5871c977a9370e4afd004d484c13bdbc1ca8f",
    "managerImplementation": "0x934F5087A8E51954C9fab032039C2b5cA979545c",
    "managerImplementationHash": "0x0c76c90c4f7054332e7f83258409ff5a90c1ad55e9e0a04a173cccd5d3fa8a41",
    "fee": {
      "implementation": "0x3efBD12C6BE0F0603f144b86097922230AF89157",
      "proxyHash": "0x20386d36f0d7dae78e38a41102bc18e0c15f9ecb9c5eccee9d1f5a1a899fd56d",
      "implementationHash": "0x51976ffa32ad9ca32f9f72af6cc1081ba029544fb1f57f083f86eae4c756e061"
    },
    "delegates": [
      {
        "address": "0x78e211c8f0EE8a2Baf1978F9A7D86A99188EEfE3",
        "hash": "0x4e86c4b531f5644045a8561db7058174f1c3bcebb6a08ad3675736416c3b83f8"
      },
      {
        "address": "0xA2759fd6826cBeECEEA32B76006D55f5dec9CaE9",
        "hash": "0xee10cb8da12ebef3eddc8935d21eec0b80938ad907a06f69d2b34500d4d45ff2"
      }
    ]
  }
});
export async function verifyCctpxContractIdentity(client:PublicClient,domain:number,atBlock?:bigint){
 const expected=authenticated[domain];
 if(!expected)throw new Error('No authenticated CCTPx deployment fingerprints');
 const service=getAddress(cctpxServiceAddresses.mainnet);
 const transmitter=getAddress(documentedMainnetContracts(domain).messageTransmitter.toLowerCase());
 const manager=getAddress('0x8c27579e24f9f19d96724e19fc059dacd1469e10');
 const block=await client.getBlock(atBlock===undefined?{blockTag:'latest'}:{blockNumber:atBlock});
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

export async function verifyCctpxDestinationTransmitter(client:PublicClient,domain:number,blockNumber:bigint){
 const expected=authenticated[domain];
 if(!expected)throw new Error('No authenticated destination transmitter fingerprint');
 const transmitter=getAddress(documentedMainnetContracts(domain).messageTransmitter.toLowerCase());
 const block=await client.getBlock({blockNumber});
 const finalized=await client.getBlock({blockTag:'finalized'});
 if(finalized.number===null||blockNumber>finalized.number)throw new Error('Destination identity block not finalized');
 const evidence=await verifyProxy(client,expected.chainId,transmitter,expected.transmitter,blockNumber);
 if(evidence.blockHash!==block.hash||(await client.getBlock({blockNumber})).hash!==block.hash)throw new Error('Destination identity block mismatch');
 return {domain,chainId:expected.chainId,transmitter,blockNumber,blockHash:block.hash,identityVerified:true as const,settlementVerified:false as const};
}

export async function verifyCctpxFeeIdentity(client:PublicClient,domain:number,blockNumber:bigint){
 const expected=authenticated[domain];
 if(!expected)throw Error('No authenticated CCTPx fee deployment');
 return verifyProxy(client,expected.chainId,getAddress('0x88e0fee76fe71f467009dfddcfa759ddc6b1a575'),expected.fee,blockNumber);
}
