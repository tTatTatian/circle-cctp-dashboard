import {recoverCctpxAttestationSigners} from '../src/protocol/cctpxAttestationSignatures';
import {reconstructHeader} from '../src/protocol/blockCommitmentEvidence';
import {verifyStateWitness} from '../src/protocol/stateWitness';
import {createPublicClient,http,decodeFunctionData,parseAbi,keccak256,encodeAbiParameters,toHex,type Hex} from 'viem';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
const fixtures=[{domain:0,hash:'0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0'},{domain:6,hash:'0xdc0e9aeaa49902f940013cc31d2ca62302ad0ebdfc9c61fe413a7776c102707b'}] as const;
async function main(){
 for(const f of fixtures){
 const network=documentedUsdcNetwork(f.domain);
 for(const url of [...network.urls,...(f.domain===0?['https://eth.llamarpc.com','https://rpc.ankr.com/eth','https://ethereum.public.blockpi.network/v1/rpc/public','https://rpc.flashbots.net','https://1rpc.io/eth','https://eth.merkle.io']:['https://base.gateway.tenderly.co','https://base.public.blockpi.network/v1/rpc/public'])]){
 const client=createPublicClient({transport:http(url,{timeout:20000,retryCount:0})});
 try{
 if(await client.getChainId()!==network.chainId)throw Error('Wrong chain');
 const tx=await client.getTransaction({hash:f.hash});
 if(!tx.to||tx.to.toLowerCase()!==network.messageTransmitter.toLowerCase()||tx.blockNumber===null||!tx.blockHash)throw Error('Missing transaction anchor');
 const {args:[message,attestation]}=decodeFunctionData({abi:parseAbi(['function receiveMessage(bytes,bytes) returns (bool)']),data:tx.input});
 const {signers}=await recoverCctpxAttestationSigners(message,attestation);
 const layout=f.domain===0?{implementation:'0xa30c41865729c248067704d4db9f38385cbe1186',hash:'0x297080a27a2eac52d1be79af05bfa640a70b9dbc80f68fbb9e8db530e44924fd'} as const:{implementation:'0x7db629f6acc20be49a0a7565c21cc178e9ac21e3',hash:'0x1c103738027742a17d3758356fc53deff294f9ac593189e104542e781c6f04a5'} as const;
 const membershipSlots=signers.map(signer=>keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'}],[signer,6n])));
 const proxySlot='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc' as const;
 const nonce=('0x'+message.slice(26,90)) as Hex;
 const slot=keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[nonce,29n]));
 for(const height of [tx.blockNumber-1n,tx.blockNumber]){
 const block=await client.getBlock({blockNumber:height});
 const slots=[slot,toHex(4n,{size:32}),proxySlot,...membershipSlots];
 const proof=await client.getProof({address:tx.to,storageKeys:slots,blockNumber:height});
 const verified=verifyStateWitness(block.stateRoot,tx.to,slots,proof);
 let headerHashVerified=false,configurationWitnessVerified=false,configurationReason:string|undefined;
 try{
 const raw=await client.request({method:'eth_getBlockByHash',params:[block.hash,false]} as never);
 const header=reconstructHeader(raw);
 headerHashVerified=header.hash===block.hash&&header.stateRoot===block.stateRoot&&header.height===height;
 const implementationProof=await client.getProof({address:layout.implementation,storageKeys:[],blockNumber:height});
 const implementation=verifyStateWitness(block.stateRoot,layout.implementation,[],implementationProof);
 const code=await client.getBytecode({address:layout.implementation,blockNumber:height});
 const values=verified.values.map(v=>v.value);
 configurationWitnessVerified=headerHashVerified&&values[0]===(height===tx.blockNumber?1n:0n)&&values[1]===BigInt(signers.length)&&values[2]===BigInt(layout.implementation)&&values.slice(3).every(v=>v>0n)&&new Set(values.slice(3)).size===signers.length&&implementation.codeHash.toLowerCase()===layout.hash&&!!code&&keccak256(code)===layout.hash;
 }catch(e){configurationReason=e instanceof Error?e.message.split('\n')[0].slice(0,160):'unknown';}
 if((await client.getBlock({blockNumber:height})).hash!==block.hash)throw Error('Witness block changed');
 console.log(JSON.stringify({domain:f.domain,host:new URL(url).hostname,height:String(height),stateRoot:block.stateRoot,accountNodes:proof.accountProof.length,storageNodes:proof.storageProof.map(p=>p.proof.length),proofAvailable:true,cryptographicallyVerified:verified.verifiedAgainstSuppliedRoot,headerHashVerified,configurationWitnessVerified,configurationReason,signerCount:signers.length,consensusAuthenticated:false,values:verified.values.map(v=>({slot:v.slot,value:String(v.value)})),authorization:false}));
 }
 }catch(e){console.log(JSON.stringify({domain:f.domain,host:new URL(url).hostname,proofAvailable:false,reason:e instanceof Error?e.message.split('\n')[0].slice(0,160):'unknown',authorization:false}));}
 }
 }
}
main().catch(()=>{process.exitCode=1;});
