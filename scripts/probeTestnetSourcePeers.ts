import {createPublicClient,http,parseAbiItem,parseAbi,keccak256} from 'viem';
import {TESTNET_MESSENGER,TESTNET_TRANSMITTER,TESTNET_USDC} from '../src/protocol/testnetSubmissionBoundary';
const endpoints=['https://base-sepolia-rpc.publicnode.com','https://sepolia.base.org'];
const clients=endpoints.map(url=>createPublicClient({transport:http(url,{timeout:10000,retryCount:0})}));
const deposit=parseAbiItem('event DepositForBurn(address indexed burnToken,uint256 amount,address indexed depositor,bytes32 mintRecipient,uint32 destinationDomain,bytes32 destinationTokenMessenger,bytes32 destinationCaller,uint256 maxFee,uint32 indexed minFinalityThreshold,bytes hookData)');
async function main(){
 const heads=await Promise.all(clients.map(async c=>{if(await c.getChainId()!==84532)throw Error('Incorrect chain');return c.getBlock({blockTag:'finalized'});}));
 const height=heads[0].number<heads[1].number?heads[0].number:heads[1].number;
 const records=await Promise.all(clients.map(async c=>{
  const [block,token,messenger,transmitter,decimals,logs]=await Promise.all([
   c.getBlock({blockNumber:height}),c.getCode({address:TESTNET_USDC,blockNumber:height}),c.getCode({address:TESTNET_MESSENGER,blockNumber:height}),c.getCode({address:TESTNET_TRANSMITTER,blockNumber:height}),
   c.readContract({address:TESTNET_USDC,abi:parseAbi(['function decimals() view returns (uint8)']),functionName:'decimals',blockNumber:height}),
   c.getLogs({address:TESTNET_MESSENGER,event:deposit,args:{burnToken:TESTNET_USDC},fromBlock:height-19n,toBlock:height,strict:true})
  ]);
  if(!token||!messenger||!transmitter||[token,messenger,transmitter].some(x=>x==='0x')||decimals!==6)throw Error('Unexpected testnet contract observation');
  return {blockHash:block.hash,token:keccak256(token),messenger:keccak256(messenger),transmitter:keccak256(transmitter),logs:logs.map(x=>x.transactionHash+':'+x.logIndex).sort()};
 }));
 if(JSON.stringify(records[0])!==JSON.stringify(records[1]))throw Error('Public peer observations disagree');
 console.log('TESTNET_SOURCE_RPC_EVIDENCE',JSON.stringify({status:'candidate',authorization:false,chainId:84532,finalizedBlock:String(height),blockHash:records[0].blockHash,matchingLogCount:records[0].logs.length}));
}
main().catch(e=>console.log('TESTNET_SOURCE_RPC_EVIDENCE',JSON.stringify({status:'unresolved',authorization:false,reason:e instanceof Error?e.message.split('\n')[0]:'RPC unavailable'})));
