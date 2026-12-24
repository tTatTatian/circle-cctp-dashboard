import {verifyStateWitness} from '../src/protocol/stateWitness';
import {createPublicClient,http,decodeFunctionData,parseAbi,keccak256,encodeAbiParameters,toHex,type Hex} from 'viem';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
const fixtures=[{domain:0,hash:'0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0'},{domain:6,hash:'0xdc0e9aeaa49902f940013cc31d2ca62302ad0ebdfc9c61fe413a7776c102707b'}] as const;
async function main(){
 for(const f of fixtures){
 const network=documentedUsdcNetwork(f.domain);
 for(const url of [...network.urls,...(f.domain===0?['https://eth.llamarpc.com','https://rpc.ankr.com/eth','https://ethereum.public.blockpi.network/v1/rpc/public']:['https://base.gateway.tenderly.co','https://base.public.blockpi.network/v1/rpc/public'])]){
 const client=createPublicClient({transport:http(url,{timeout:20000,retryCount:0})});
 try{
 if(await client.getChainId()!==network.chainId)throw Error('Wrong chain');
 const tx=await client.getTransaction({hash:f.hash});
 if(!tx.to||tx.blockNumber===null)throw Error('Missing transaction anchor');
 const {args:[message]}=decodeFunctionData({abi:parseAbi(['function receiveMessage(bytes,bytes) returns (bool)']),data:tx.input});
 const nonce=('0x'+message.slice(26,90)) as Hex;
 const slot=keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[nonce,29n]));
 for(const height of [tx.blockNumber-1n,tx.blockNumber]){
 const block=await client.getBlock({blockNumber:height});
 const slots=[slot,toHex(4n,{size:32})];
 const proof=await client.getProof({address:tx.to,storageKeys:slots,blockNumber:height});
 const verified=verifyStateWitness(block.stateRoot,tx.to,slots,proof);
 if((await client.getBlock({blockNumber:height})).hash!==block.hash)throw Error('Witness block changed');
 console.log(JSON.stringify({domain:f.domain,host:new URL(url).hostname,height:String(height),stateRoot:block.stateRoot,accountNodes:proof.accountProof.length,storageNodes:proof.storageProof.map(p=>p.proof.length),proofAvailable:true,cryptographicallyVerified:verified.verifiedAgainstSuppliedRoot,consensusAuthenticated:false,values:verified.values.map(v=>({slot:v.slot,value:String(v.value)})),authorization:false}));
 }
 }catch(e){console.log(JSON.stringify({domain:f.domain,host:new URL(url).hostname,proofAvailable:false,reason:e instanceof Error?e.message.split('\n')[0].slice(0,160):'unknown',authorization:false}));}
 }
 }
}
main().catch(()=>{process.exitCode=1;});
