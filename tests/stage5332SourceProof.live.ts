import {createPublicClient,http,decodeAbiParameters,parseAbiItem,toEventSelector,getAddress,formatUnits,type Hex} from 'viem';
import {fetchMainnetEurcRegistry} from '../src/protocol/cctpxRegistry';
import {decodeCctpxMessageBody} from '../src/protocol/cctpxMessage';
import {inspectCanonicalCctpxIntent} from '../src/protocol/cctpxCanonicalIntent';
import {verifyCctpxContractIdentity} from '../src/protocol/cctpxContractIdentity';
import {extractCctpxWalletCall} from '../src/protocol/cctpxWalletCall';
import {decodeCctpxDirectTransfer} from '../src/protocol/cctpxDecoder';
import {documentedMainnetContracts} from '../src/protocol/trustedContracts';
import {writeFileSync} from 'node:fs';
const client=createPublicClient({transport:http('https://base.drpc.org',{timeout:20000,retryCount:0})});
const hashes=['0x1d2166edc1ff0265f41747f49b3089d4a4102e5f480f68ee95038566df955fd6','0x1f55542d8e73f30e9084528b17a80bb5f3175ad8001045fdb9778ee759712d59'] as Hex[];
const transmitter=documentedMainnetContracts(6).messageTransmitter;
const topic=toEventSelector(parseAbiItem('event MessageSent(bytes message)'));
const evidence=[];
for(const hash of hashes){
 const row:Record<string,unknown>={hash,authorization:false};
 try{
  const receipt=await client.getTransactionReceipt({hash});
  const logs=receipt.logs.filter(l=>getAddress(l.address)===getAddress(transmitter)&&l.topics[0]===topic);
  if(logs.length!==1)throw Error('Nonunique protocol message');
  const [message]=decodeAbiParameters([{type:'bytes'}],logs[0].data);
  const body=decodeCctpxMessageBody(('0x'+message.slice(298)) as Hex);
  const intent={wallet:body.sourceAddress,recipient:body.destinationAddress,amount:formatUnits(body.amount,6),source:6,destination:0};
  // Reconstructed from the message, not authenticated ownership/journal evidence.
  row.messageDerivedIntent=true;
  const tx=await client.getTransaction({hash});
  const trace=await client.request({method:'debug_traceTransaction',params:[hash,{tracer:'callTracer',timeout:'10s'}]} as never);
  const call=extractCctpxWalletCall(trace,tx,intent.wallet,'mainnet');
  row.callMatched=true;
  const decoded=decodeCctpxDirectTransfer(call,'mainnet',6);
  row.directAbiMatched=true;
  row.threshold=decoded.minFinalityThreshold;
  const registry=await fetchMainnetEurcRegistry(6,0);
  const original=await inspectCanonicalCctpxIntent(client,{hash,chainId:8453,environment:'mainnet',settlementOnlyContractSource:true,intent,registry,transmitter});
  row.messageMatched=true;row.sourceKind=original.sourceKind;row.callHash=original.sourceCallHash;
  const identity=await verifyCctpxContractIdentity(client,6,original.blockNumber);
  row.identityMatched=identity.blockHash===original.blockHash;
 }catch(e){row.blocker=e instanceof Error?e.message.split('\n')[0]:String(e);}
 evidence.push(row);
}
writeFileSync('source-proof-candidates.json',JSON.stringify(evidence,null,2));
console.log(JSON.stringify(evidence));
