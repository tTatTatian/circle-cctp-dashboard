import {getAddress,parseAbi,type Address,type PublicClient} from 'viem';
export const attesterAbi=parseAbi(['function signatureThreshold() view returns (uint256)','function getNumEnabledAttesters() view returns (uint256)','function getEnabledAttester(uint256 index) view returns (address)','function isEnabledAttester(address attester) view returns (bool)']);
export async function inspectAttesters(client:PublicClient,transmitter:Address,chainId:number){
 if(await client.getChainId()!==chainId)throw new Error('RPC chain mismatch');
 const blockNumber=await client.getBlockNumber();
 const read={address:getAddress(transmitter),abi:attesterAbi,blockNumber} as const;
 const threshold=await client.readContract({...read,functionName:'signatureThreshold'});
 const count=await client.readContract({...read,functionName:'getNumEnabledAttesters'});
 if(count<1n||count>256n||threshold<1n||threshold>count)throw new Error('Invalid attester configuration');
 const enabled:Address[]=[];
 for(let i=0n;i<count;i++){
  const address=getAddress(await client.readContract({...read,functionName:'getEnabledAttester',args:[i]}));
  if(BigInt(address)===0n||enabled.includes(address)||!await client.readContract({...read,functionName:'isEnabledAttester',args:[address]}))throw new Error('Inconsistent attester configuration');
  enabled.push(address);
 }
 return {blockNumber,threshold:Number(threshold),enabled,transmitter:read.address,chainId};
}
// Inspection only: caller must verify ABI, transmitter identity, proxy and finality independently.
