import {parseAbi,type PublicClient,type Hex} from 'viem';
import {verifyCctpxDestinationTransmitter} from './cctpxContractIdentity';

export async function inspectCctpxNonce(client:PublicClient,domain:number,nonce:Hex){
 if(!/^0x[0-9a-fA-F]{64}$/.test(nonce)||BigInt(nonce)===0n)throw new Error('Invalid attested nonce');
 const block=await client.getBlock({blockTag:'finalized'});
 if(block.number===null||!block.hash)throw new Error('Missing finalized destination block');
 const identity=await verifyCctpxDestinationTransmitter(client,domain,block.number);
 if(identity.blockHash!==block.hash)throw new Error('Destination identity mismatch');
 const used=await client.readContract({address:identity.transmitter,abi:parseAbi(['function usedNonces(bytes32) view returns (uint256)']),functionName:'usedNonces',args:[nonce],blockNumber:block.number});
 if(used!==0n&&used!==1n)throw new Error('Unexpected nonce state');
 if(await client.getChainId()!==identity.chainId||(await client.getBlock({blockNumber:block.number})).hash!==block.hash)throw new Error('Destination observation changed');
 return {domain,nonce,blockHash:block.hash,blockNumber:block.number,consumed:used===1n,replacementAllowed:false as const,retryAuthorized:false as const,settlementVerified:false as const};
}
// A finalized unused nonce is not sufficient to authorize retry:
// pending/latest state, attestation binding and execution locking are required.
