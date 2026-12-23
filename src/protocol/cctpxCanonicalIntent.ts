import {assertCctpxSourceMessage} from './cctpxSourceMessageBinding';
import {getAddress,parseAbiItem,toEventSelector,decodeAbiParameters,keccak256,type PublicClient,type Hex,type Address} from 'viem';
import {inspectCctpxNativeFeePolicy} from './cctpxFeePolicy';
import {decodeCctpxSignedQuote} from './cctpxSignedQuote';
import {decodeCctpxDirectTransfer} from './cctpxDecoder';
import {matchEurcIntent,type EurcIntent} from './cctpxIntentBinding';
const messageTopic=toEventSelector(parseAbiItem('event MessageSent(bytes message)'));
export async function inspectCanonicalCctpxIntent(client:PublicClient,input:{hash:Hex;chainId:number;environment:'mainnet'|'testnet';intent:EurcIntent;registry:{tokenId:string;decimals:number};transmitter:Address}){
 if(await client.getChainId()!==input.chainId)throw new Error('Wrong source chain');
 const tx=await client.getTransaction({hash:input.hash});
 const receipt=await client.getTransactionReceipt({hash:input.hash});
 if(tx.hash!==input.hash||receipt.transactionHash!==input.hash||receipt.status!=='success'||tx.blockHash!==receipt.blockHash)throw new Error('Unconfirmed source transfer');
 if((await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Noncanonical source receipt');
 const finalized=await client.getBlock({blockTag:'finalized'});
 if(finalized.number===null||receipt.blockNumber>finalized.number)throw new Error('Source transfer not finalized');
 const code=await client.getCode({address:tx.from,blockNumber:receipt.blockNumber});
 if(code!==undefined&&code!=='0x')throw new Error('Contract-mediated source requires separate authorization');
 const decoded=decodeCctpxDirectTransfer(tx,input.environment,input.intent.source);
 if(!matchEurcIntent(input.intent,decoded,input.registry))throw new Error('EURC intent mismatch');
 const quote=decoded.signedQuote==='0x'?null:decodeCctpxSignedQuote(decoded.signedQuote);
 const nativeFeePolicy=quote?inspectCctpxNativeFeePolicy(decoded):null;
 if(!nativeFeePolicy&&decoded.minFinalityThreshold<2000)throw new Error('Missing pre-finality quote');
 const messages=receipt.logs.filter(l=>getAddress(l.address)===getAddress(input.transmitter)&&l.topics[0]===messageTopic);
 if(messages.length!==1)throw new Error('Expected unique CCTP source message');
 const [message]=decodeAbiParameters([{type:'bytes'}],messages[0].data);
 assertCctpxSourceMessage(message,decoded,input.environment);
 if(await client.getChainId()!==input.chainId||(await client.getBlock({blockNumber:receipt.blockNumber})).hash!==receipt.blockHash)throw new Error('Source observation changed');
 return {sourceMessage:message,sourceTx:input.hash,blockNumber:receipt.blockNumber,blockHash:receipt.blockHash,decoded,quote,nativeFeePolicy,messageHash:keccak256(message),messageLog:messages[0],retryAuthorized:false as const};
}
// Candidate only: chain/domain mapping, registry, transmitter and proxy identity
// must be independently verified before recovery authorization.
