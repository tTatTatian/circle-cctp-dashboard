import {createPublicClient,http,type Hex} from 'viem';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {reconstructHeader,verifyBlockReceipts,verifyRawBlockTransactions,verifyRpcBlockTransactions} from '../src/protocol/blockCommitmentEvidence';
const fixtures=[{domain:0,hash:'0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0'},{domain:6,hash:'0xdc0e9aeaa49902f940013cc31d2ca62302ad0ebdfc9c61fe413a7776c102707b'}] as const;
const explain=(e:unknown)=>e instanceof Error?e.message.split('\n')[0].slice(0,160):'unknown';
async function main(){
 for(const f of fixtures){
 const n=documentedUsdcNetwork(f.domain);
 for(const url of [...n.urls,...(f.domain===0?['https://eth.llamarpc.com','https://rpc.flashbots.net','https://1rpc.io/eth']:['https://base.gateway.tenderly.co'])]){
 const client=createPublicClient({transport:http(url,{timeout:15000,retryCount:0})});
 const request=(method:string,params:unknown[])=>client.request({method,params} as never) as Promise<unknown>;
 const base={domain:f.domain,host:new URL(url).hostname,target:f.hash,consensusAuthenticated:false,executionReplayed:false,authorization:false};
 try{
 if(await client.getChainId()!==n.chainId)throw Error('Wrong chain');
 const tx=await client.getTransaction({hash:f.hash});
 if(!tx.blockHash||tx.blockNumber===null||tx.to?.toLowerCase()!==n.messageTransmitter.toLowerCase())throw Error('Fixture transaction mismatch');
 const block=await request('eth_getBlockByHash',[tx.blockHash,false]);
 const header=reconstructHeader(block);
 if(header.hash.toLowerCase()!==tx.blockHash.toLowerCase()||header.height!==tx.blockNumber)throw Error('Header anchor mismatch');
 const parent=reconstructHeader(await request('eth_getBlockByHash',[header.parentHash,false]));
 if(parent.height+1n!==header.height)throw Error('Parent height mismatch');
 let receiptRootVerified=false,transactionRootVerified=false,transactionMethod:string|undefined,receiptError:string|undefined,rawError:string|undefined,index:number|undefined;
 try{const receipts=await request('eth_getBlockReceipts',[header.hash]);const result=verifyBlockReceipts(block,receipts,f.domain,f.hash);index=result.index;receiptRootVerified=true;}catch(e){receiptError=explain(e);}
 try{const raw=await request('debug_getRawBlock',[header.hash]);if(typeof raw!=='string')throw Error('Raw block missing');transactionRootVerified=verifyRawBlockTransactions(raw as Hex,block).transactionRootVerified;transactionMethod='raw-block';}catch(e){rawError=explain(e);}
 if(!transactionRootVerified){
 try{const full=await request('eth_getBlockByHash',[header.hash,true]);transactionRootVerified=verifyRpcBlockTransactions(block,full,f.domain).transactionRootVerified;transactionMethod='reconstructed-signed-envelopes';}catch(e){rawError=(rawError??'')+'; reconstruction: '+explain(e);}
 }
 if((await client.getBlock({blockNumber:header.height})).hash!==header.hash)throw Error('Anchor changed');
 console.log(JSON.stringify({...base,headerHashVerified:true,parentHashVerified:true,blockHash:header.hash,height:String(header.height),stateRoot:header.stateRoot,parentStateRoot:parent.stateRoot,receiptRootVerified,transactionRootVerified,transactionMethod,index,receiptError,rawError}));
 }catch(e){console.log(JSON.stringify({...base,headerHashVerified:false,error:explain(e)}));}
 }
 }
}
main().catch(()=>{process.exitCode=1;});
