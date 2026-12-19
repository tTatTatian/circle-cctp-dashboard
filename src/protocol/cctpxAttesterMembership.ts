import {parseAbi,type PublicClient,type Hex} from 'viem';
import {verifyCctpxDestinationTransmitter} from './cctpxContractIdentity';
import {recoverCctpxAttestationSigners} from './cctpxAttestationSignatures';
const abi=parseAbi(['function signatureThreshold() view returns (uint256)','function isEnabledAttester(address) view returns (bool)']);
export async function inspectCctpxAttesterMembership(client:PublicClient,input:{domain:number;message:Hex;attestation:Hex}){
 const recovered=await recoverCctpxAttestationSigners(input.message,input.attestation);
 const block=await client.getBlock({blockTag:'finalized'});
 if(block.number===null||!block.hash)throw new Error('Missing finalized block');
 const identity=await verifyCctpxDestinationTransmitter(client,input.domain,block.number);
 if(identity.blockHash!==block.hash)throw new Error('Identity block mismatch');
 const threshold=await client.readContract({address:identity.transmitter,abi,functionName:'signatureThreshold',blockNumber:block.number});
 if(threshold===0n||BigInt(recovered.signers.length)!==threshold)throw new Error('Attestation threshold mismatch');
 for(const signer of recovered.signers){
 if(!await client.readContract({address:identity.transmitter,abi,functionName:'isEnabledAttester',args:[signer],blockNumber:block.number}))throw new Error('Untrusted attester');
 }
 if(await client.getChainId()!==identity.chainId||(await client.getBlock({blockNumber:block.number})).hash!==block.hash)throw new Error('Attester observation changed');
 return {...recovered,threshold,blockHash:block.hash,blockNumber:block.number,membershipMatched:true as const,thresholdMatched:true as const,attestationVerified:false as const};
}
// Candidate evidence until ABI compatibility and contract signature rules are tested.
