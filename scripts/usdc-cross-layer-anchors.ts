import {createPublicClient,http,toHex,type Hex} from 'viem';
import {verifyFullBeaconBody} from '../src/protocol/beaconBodySsz';
import {reconstructHeader} from '../src/protocol/blockCommitmentEvidence';
import {verifyStateWitness} from '../src/protocol/stateWitness';
import {verifyBeaconLink,baseL1Origin,verifyBaseOriginHeader,baseOutputRoot} from '../src/protocol/crossLayerAnchors';
const ETH=['https://ethereum-rpc.publicnode.com','https://eth.drpc.org','https://mainnet.gateway.tenderly.co'];
const BASE=['https://base.drpc.org','https://base.gateway.tenderly.co'];
const beacon='https://ethereum-beacon-api.publicnode.com';
const ethTarget='0x33bda3ebc929c95683a80de01fb5ccab841ad425624bdc925b42ec0d2a60da57';
const baseTarget='0xbca58da54b4756753b5055d3483b1f7489a0290e48e01dc2296211546685eb4c';
const passer='0x4200000000000000000000000000000000000016';
const reason=(e:unknown)=>e instanceof Error?e.message.split('\n')[0].slice(0,180):'unknown';
const peer=(url:string)=>createPublicClient({transport:http(url,{retryCount:0,timeout:20000})});
const rpc=(c:ReturnType<typeof peer>,method:string,params:unknown[])=>c.request({method,params} as never) as Promise<Record<string,unknown>>;
const emit=(o:unknown)=>console.log(JSON.stringify(o,(_,v)=>typeof v==='bigint'?v.toString():v));
async function beaconJson(path:string){
 const r=await fetch(beacon+path,{redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('Beacon HTTP '+r.status);return r.json();
}
async function checkBeacon(c:ReturnType<typeof peer>,block:Record<string,unknown>){
 const h=reconstructHeader(block),next=await rpc(c,'eth_getBlockByNumber',[toHex(h.height+1n),false]);
 const root=next.parentBeaconBlockRoot;
 if(typeof root!=='string'||!/^0x[0-9a-f]{64}$/i.test(root))throw Error('Missing parent beacon root');
 const [header,body]=await Promise.all([beaconJson('/eth/v1/beacon/headers/'+root),beaconJson('/eth/v2/beacon/blocks/'+root)]);
 const evidence=verifyBeaconLink(block,next,header,body);
 let fullBody:{beaconBodyRootVerified:boolean;bodyRoot?:Hex;fork?:string;bodyError?:string}={beaconBodyRootVerified:false};
 try{fullBody=verifyFullBeaconBody(body,header.data.header.message.body_root);}catch(e){fullBody.bodyError=reason(e);}
 return {...evidence,...fullBody,beaconProvider:new URL(beacon).hostname,providerReportedCanonical:header?.data?.canonical===true,providerReportedFinalized:body?.finalized===true};
}
async function main(){
 for(const url of ETH){
 const c=peer(url),host=new URL(url).hostname;
 try{
 if(await c.getChainId()!==1)throw Error('Not Ethereum');
 const block=await rpc(c,'eth_getBlockByHash',[ethTarget,false]);
 if(reconstructHeader(block).hash!==ethTarget)throw Error('Wrong fixture');
 emit({kind:'ethereum-beacon-link',host,...await checkBeacon(c,block)});
 }catch(e){emit({kind:'ethereum-beacon-link',host,error:reason(e),authorization:false});}
 }
 for(const url of BASE){
 const c=peer(url),host=new URL(url).hostname;
 try{
 if(await c.getChainId()!==8453)throw Error('Not Base');
 const block=await rpc(c,'eth_getBlockByHash',[baseTarget,false]),full=await rpc(c,'eth_getBlockByHash',[baseTarget,true]);
 const header=reconstructHeader(block);
 if(header.hash!==baseTarget)throw Error('Wrong fixture');
 const origin=baseL1Origin(block,full);
 emit({kind:'base-origin-transaction',host,...origin});
 for(const eth of ETH.slice(0,2)){
 try{
 const l1=peer(eth);if(await l1.getChainId()!==1)throw Error('Not Ethereum');
 const originBlock=await rpc(l1,'eth_getBlockByHash',[origin.hash,false]);
 emit({kind:'base-origin-header',host,ethHost:new URL(eth).hostname,...verifyBaseOriginHeader(origin,originBlock)});
 // The L1 origin isn't itself a commitment to the derived L2 output.
 }catch(e){emit({kind:'base-origin-header',host,ethHost:new URL(eth).hostname,error:reason(e),authorization:false});}
 }
 try{
 const proof=await c.getProof({address:passer,storageKeys:[],blockNumber:header.height});
 const verified=verifyStateWitness(header.stateRoot,passer,[],proof);
 emit({kind:'base-output-root',host,accountWitnessVerified:true,...baseOutputRoot(block,verified.storageRoot)});
 }catch(e){emit({kind:'base-output-root',host,error:reason(e),authorization:false});}
 }catch(e){emit({kind:'base-origin-transaction',host,error:reason(e),authorization:false});}
 }
}
main().catch(()=>{process.exitCode=1;});
