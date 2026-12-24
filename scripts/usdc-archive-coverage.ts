import {createPublicClient,http,decodeFunctionData,parseAbi,type Hex} from 'viem';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {inspectHistoricalAttestation} from '../src/protocol/cctpxHistoricalAttestation';
const fixtures=[{domain:0,hash:'0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0'},{domain:6,hash:'0xdc0e9aeaa49902f940013cc31d2ca62302ad0ebdfc9c61fe413a7776c102707b'}] as const;
async function main(){
 for(const fixture of fixtures){
 const network=documentedUsdcNetwork(fixture.domain);
 const additional=fixture.domain===0?['https://eth.llamarpc.com','https://rpc.ankr.com/eth','https://ethereum.public.blockpi.network/v1/rpc/public']:['https://base.llamarpc.com','https://rpc.ankr.com/base','https://base.public.blockpi.network/v1/rpc/public','https://base.gateway.tenderly.co'];
 for(const url of [...new Set([...network.urls,...additional])]){
 const client=createPublicClient({transport:http(url,{timeout:20000,retryCount:0})});
 try{
 const tx=await client.getTransaction({hash:fixture.hash as Hex});
 const {args:[message,attestation]}=decodeFunctionData({abi:parseAbi(['function receiveMessage(bytes,bytes) returns (bool)']),data:tx.input});
 const result=await inspectHistoricalAttestation(client,{hash:fixture.hash,chainId:network.chainId,domain:fixture.domain,message,attestation});
 console.log(JSON.stringify({domain:fixture.domain,host:new URL(url).hostname,prestateMatched:result.transactionPrestateMatched,trace:result.traceEvidence.status,configuration:result.configurationPrestate.status,nonce:result.nonceStorage.status,authorization:false}));
 }catch(e){console.log(JSON.stringify({domain:fixture.domain,host:new URL(url).hostname,status:'unresolved',reason:e instanceof Error?e.message.split('\n')[0].slice(0,200):'unknown',authorization:false}));}
 }
 }
}
main().catch(()=>{process.exitCode=1;});
