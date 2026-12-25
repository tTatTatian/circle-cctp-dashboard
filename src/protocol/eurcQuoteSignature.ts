import {getAddress,parseAbi,recoverTypedDataAddress,type Hex} from 'viem';
import {decodeCctpxSignedQuote} from './cctpxSignedQuote';
import {verifyCctpxFeeIdentity} from './cctpxContractIdentity';
import {independentRead} from './conventionalRpc';
import {requireAgreement} from './conventionalCctp';
// FeeManager.sol and EIP712TypeHashes.sol, exact runtime matches on both chains,
// read-only evidence run 51793334967.
export const eurcFeeManager=getAddress('0x88e0fee76fe71f467009dfddcfa759ddc6b1a575');
export const eurcQuoteTypes={QuoteItem:[{name:'quoteType',type:'string'},{name:'quoteArgsHash',type:'bytes32'},{name:'amount',type:'uint256'}],Quote:[{name:'items',type:'QuoteItem[]'},{name:'expiry',type:'uint256'},{name:'feeToken',type:'address'},{name:'nonce',type:'uint256'}]} as const;
export function eurcQuoteDomain(source:number){
 if(source!==0&&source!==6)throw Error('Unsupported EURC fee signer domain');
 return {name:'FeeManager',version:'1',chainId:source===0?1:8453,verifyingContract:eurcFeeManager};
}
const signerAbi=parseAbi(['function isTrustedQuoteSigner(address signer) view returns (bool)']);
const halfOrder=0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;
export async function recoverEurcQuoteSigner(source:number,blob:Hex){
 const q=decodeCctpxSignedQuote(blob);
 const s=BigInt('0x'+q.signature.slice(66,130)),v=q.signature.slice(-2).toLowerCase();
 if(s===0n||s>halfOrder||!['1b','1c'].includes(v))throw Error('Noncanonical Circle quote signature');
 return getAddress(await recoverTypedDataAddress({domain:eurcQuoteDomain(source),types:eurcQuoteTypes,primaryType:'Quote',message:{items:q.items,expiry:q.expiry,feeToken:q.feeToken,nonce:q.nonce},signature:q.signature}));
}
export async function verifyEurcQuoteSignature(source:number,blob:Hex){
 const signer=await recoverEurcQuoteSigner(source,blob);
 const heads=await independentRead(source,'EURC fee manager signer heads',c=>c.getBlockNumber());
 const anchor=heads[0]<heads[1]?heads[0]:heads[1];
 return requireAgreement(await independentRead(source,'EURC trusted quote signer',async c=>{
  const identity=await verifyCctpxFeeIdentity(c,source,anchor);
  const trusted=await c.readContract({address:eurcFeeManager,abi:signerAbi,functionName:'isTrustedQuoteSigner',args:[signer],blockNumber:anchor});
  if(!trusted||!identity.blockHash||(await c.getBlock({blockNumber:anchor})).hash!==identity.blockHash)throw Error('Circle quote signer is not independently trusted at canonical block');
  return {signer,blockNumber:anchor,blockHash:identity.blockHash,quoteSignatureVerified:true as const};
 },30000));
}
