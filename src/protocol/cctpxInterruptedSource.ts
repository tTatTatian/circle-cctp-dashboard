import {getAddress,type Hex,type PublicClient} from 'viem';
import {inspectCanonicalCctpxIntent} from './cctpxCanonicalIntent';
import {verifyCctpxContractIdentity} from './cctpxContractIdentity';
import {cctpxServiceAddresses} from './cctpxDecoder';
import {documentedMainnetContracts} from './trustedContracts';
import {fetchMainnetEurcRegistry} from './cctpxRegistry';
import type {EurcIntent} from './cctpxIntentBinding';
// Accept only a unique finalized direct transfer. A batch containing any unsupported
// transaction (including smart-account calls) is unresolved, not a completed transfer.
export async function recoverInterruptedSource(client:PublicClient,chainId:number,intent:EurcIntent,hashes:readonly string[]){
 if(![0,6].includes(intent.source)||![0,6].includes(intent.destination)||intent.source===intent.destination||hashes.length===0||hashes.length>20||hashes.some(h=>!/^0x[0-9a-f]{64}$/i.test(h)))throw Error('Unsupported interrupted source recovery');
 if(await client.getChainId()!==chainId)throw Error('Source chain mismatch');
 const registry=await fetchMainnetEurcRegistry(intent.source,intent.destination);
 const token=registry.deployments.find(d=>d.domainId===intent.source);
 if(!token)throw Error('Source token missing');
 const candidates:Hex[]=[];
 for(const hash of new Set(hashes.map(h=>h.toLowerCase() as Hex))){
  const tx=await client.getTransaction({hash});
  if(tx.hash.toLowerCase()!==hash||!tx.to||getAddress(tx.from)!==getAddress(intent.wallet))throw Error('Unsupported batch transaction');
  if(getAddress(tx.to)===getAddress(token.tokenAddress)&&tx.input.slice(0,10)==='0x095ea7b3')continue;
  if(getAddress(tx.to)!==getAddress(cctpxServiceAddresses.mainnet))throw Error('Unsupported batch target');
  const evidence=await inspectCanonicalCctpxIntent(client,{hash,chainId,environment:'mainnet',intent,registry,transmitter:documentedMainnetContracts(intent.source).messageTransmitter});
  const identity=await verifyCctpxContractIdentity(client,intent.source,evidence.blockNumber);
  if(identity.blockHash!==evidence.blockHash)throw Error('Historical source identity mismatch');
  candidates.push(hash);
 }
 if(candidates.length!==1)throw Error('No unique finalized source transfer');
 return candidates[0];
}
