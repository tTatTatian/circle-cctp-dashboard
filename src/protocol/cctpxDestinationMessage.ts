import {decodeFunctionData,parseAbi,type PublicClient,type Hex} from 'viem';
import {inspectCctpxDestinationReceipt} from './cctpxDestinationReceipt';
import {verifyCctpxDestinationTransmitter} from './cctpxContractIdentity';
import {extractCandidateAttestedNonce} from './cctpxMessageIdentity';
import {inspectCctpxExecutionFeeEvidence} from './cctpxExecutionFeeEvidence';
const abi=parseAbi(['function receiveMessage(bytes message, bytes attestation) returns (bool)']);
export async function inspectDestinationMessage(client:PublicClient,input:{hash:Hex;chainId:number;domain:number;sourceMessage:Hex}){
 const evidence=await inspectCctpxDestinationReceipt(client,input);
 const tx=await client.getTransaction({hash:input.hash});
 if(tx.hash.toLowerCase()!==input.hash.toLowerCase()||tx.blockHash!==evidence.blockHash||tx.blockNumber===null)throw new Error('Destination transaction mismatch');
 const identity=await verifyCctpxDestinationTransmitter(client,input.domain,tx.blockNumber);
 if(identity.chainId!==input.chainId||identity.blockHash!==evidence.blockHash||tx.to?.toLowerCase()!==identity.transmitter.toLowerCase())throw new Error('Destination transmitter mismatch');
 const decoded=decodeFunctionData({abi,data:tx.input});
 const [message,attestation]=decoded.args;
 const candidate=extractCandidateAttestedNonce(input.sourceMessage,message);
 const feeEvidence=message.length===684?inspectCctpxExecutionFeeEvidence(input.sourceMessage,message):null;
 if(candidate.destinationDomain!==input.domain)throw new Error('Destination domain mismatch');
 if((await client.getBlock({blockNumber:tx.blockNumber})).hash!==evidence.blockHash||await client.getChainId()!==input.chainId)throw new Error('Destination observation changed');
 return {...evidence,feeEvidence,message,attestation,nonce:candidate.nonce,candidateMessageMatched:true as const,settlementVerified:false as const,retryAuthorized:false as const};
}
// Standard direct receiveMessage candidate only. CCTPx-specific body layout,
// event binding and attestation authentication require separate verification.
