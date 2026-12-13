import {keccak256,type Address,type Hex} from 'viem';
export interface ReadChain {getChainId():Promise<number>;getBytecode(args:{address:Address}):Promise<Hex|undefined>}
export async function inspectContracts(client:ReadChain,expectedChainId:number,contracts:readonly Address[]){
 if(await client.getChainId()!==expectedChainId)throw new Error('RPC chain mismatch');
 if(!contracts.length)throw new Error('Empty contract list');
 return Promise.all(contracts.map(async address=>{const code=await client.getBytecode({address});if(!code||code==='0x')throw new Error('Missing contract bytecode: '+address);return {address,codeHash:keccak256(code)};}));
}
// Bytecode presence is not contract authenticity. Compare audited code and proxy configuration before authorization.
