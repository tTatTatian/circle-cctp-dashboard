import {createPublicClient,custom,decodeFunctionData,parseAbi,formatUnits,type Hex} from 'viem';
import {decodeCctpxMessageBody} from '../src/protocol/cctpxMessage';
import {inspectEurcSettlementWithPeers} from '../src/protocol/cctpxAuthenticatedSettlement';
import {archiveEndpoint,readOnlyArchiveRequest} from './archiveRpcPolicy';
import {writeFileSync} from 'node:fs';
const fixtures=[
 ['0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6','0xb1c5851a4d8a464d68e100318dfb50d34d7d4b6696cc82671c7fb7149cb03944'],
 ['0x1f55542d8e73f30e9084528b17a80bb5f3175ad8001045fdb9778ee759712d59','0xcc68c8de0d31b43dc5b0e512b2ca59dd9e656e1845323e8989aa0f0e1b09801a']
] as const;
const abi=parseAbi(['function receiveMessage(bytes message,bytes attestation) returns (bool)']);
const make=(url:string)=>createPublicClient({transport:custom({request:readOnlyArchiveRequest(url) as never},{retryCount:0})});
async function main(){
 const baseUrl=archiveEndpoint(process.env.CCTP_BASE_ARCHIVE_RPC,'base'),ethUrl=archiveEndpoint(process.env.CCTP_ETH_ARCHIVE_RPC,'ethereum');
 if(baseUrl===ethUrl)throw Error('Separate chain endpoints required');
 const source={chainId:8453,clients:[make('https://base.drpc.org'),make(baseUrl)]},destination={chainId:1,clients:[make('https://eth.drpc.org'),make(ethUrl)]};
 const report=[];
 for(const [sourceTx,destinationTx] of fixtures){
  const item:{sourceTx:Hex;destinationTx:Hex;candidate:boolean;authorization:false;reason?:string}={sourceTx,destinationTx,candidate:false,authorization:false};
  try{
   const tx=await destination.clients[0].getTransaction({hash:destinationTx});
   const {args:[message]}=decodeFunctionData({abi,data:tx.input});
   const body=decodeCctpxMessageBody(('0x'+message.slice(298)) as Hex);
   const threshold=Number.parseInt(message.slice(282,290),16);
   if(![1000,2000].includes(threshold))throw Error('Unsupported historical speed');
   // Message-derived fixture intent is NOT user ownership or original local journal evidence.
   const rawIntent=JSON.stringify({route:{asset:'EURC',protocol:'CCTPX',source:6,destination:0,speed:threshold===1000?'FAST':'SLOW'},review:{wallet:body.sourceAddress,recipient:body.destinationAddress,amount:formatUnits(body.amount,6)}});
   await inspectEurcSettlementWithPeers({id:'historical-fixture',state:'recovery-required',sourceTx,destinationTx},rawIntent,source,destination);
   item.candidate=true;
  }catch{item.reason='Complete independent fixture evidence unavailable or inconsistent';}
  report.push(item);
 }
 writeFileSync('archive-fixture-report.json',JSON.stringify({authorization:false,fixtureIntent:'message-derived, not user journal',report},null,2));
 console.log(JSON.stringify(report));
 if(report.some(r=>!r.candidate))process.exitCode=1;
}
main().catch(()=>{console.error('Archive diagnostic setup failed; verify configured secrets and endpoint types. No settlement authorized.');process.exitCode=1;});
