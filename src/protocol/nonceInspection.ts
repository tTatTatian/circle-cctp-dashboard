import {parseAbi,getAddress,type PublicClient,type Address,type Hex} from 'viem';
const abi=parseAbi(['function usedNonces(bytes32 nonce) view returns (uint256)']);
export async function inspectNonce(client:PublicClient,input:{chainId:number;transmitter:Address;nonce:Hex}){
 if(!/^0x[0-9a-fA-F]{64}$/.test(input.nonce)||BigInt(input.nonce)===0n)throw new Error('Invalid CCTP V2 nonce');
 if(await client.getChainId()!==input.chainId)throw new Error('RPC chain mismatch');
 const block=await client.getBlock({blockTag:'finalized'});
 const value=await client.readContract({address:getAddress(input.transmitter),abi,functionName:'usedNonces',args:[input.nonce],blockNumber:block.number});
 if(value!==0n&&value!==1n)throw new Error('Unexpected nonce state');
 const canonical=await client.getBlock({blockNumber:block.number});
 if(canonical.hash!==block.hash)throw new Error('Noncanonical nonce observation');
 return {consumed:value===1n,blockNumber:block.number,blockHash:block.hash,executionEnabled:false as const};
}
// Finalized unused state does not exclude pending or unfinalized consumption.
// Consumed state does not prove recipient settlement. No execution authorization.

export async function inspectLatestNonce(client:PublicClient,input:Parameters<typeof inspectNonce>[1]){
 if(!/^0x[0-9a-fA-F]{64}$/.test(input.nonce)||BigInt(input.nonce)===0n)throw new Error('Invalid CCTP V2 nonce');
 if(await client.getChainId()!==input.chainId)throw new Error('RPC chain mismatch');
 const block=await client.getBlock({blockTag:'latest'});
 const value=await client.readContract({address:getAddress(input.transmitter),abi,functionName:'usedNonces',args:[input.nonce],blockNumber:block.number});
 if(value!==0n&&value!==1n)throw new Error('Unexpected nonce state');
 if((await client.getBlock({blockNumber:block.number})).hash!==block.hash)throw new Error('Noncanonical latest nonce observation');
 return {consumed:value===1n,blockNumber:block.number,blockHash:block.hash,executionEnabled:false as const};
}
