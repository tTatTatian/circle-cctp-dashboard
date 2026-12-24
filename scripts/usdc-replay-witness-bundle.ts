import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs';
import {decodeFunctionData,parseAbi,keccak256,encodeAbiParameters,toHex,type Hex} from 'viem';
import {recoverCctpxAttestationSigners} from '../src/protocol/cctpxAttestationSignatures';
import {reconstructHeader,verifyRpcBlockTransactions} from '../src/protocol/blockCommitmentEvidence';
import {documentedUsdcNetwork} from '../src/protocol/usdcEvmNetworks';
import {normalizeAccesses,traceAccessHints,verifyReplayAccount,verifyReplayBundle,parseWitnessProof,type WitnessAccess,type WitnessEntry} from '../src/protocol/replayWitnessBundle';
const fixtures=[{domain:0,hash:'0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0'},{domain:6,hash:'0xdc0e9aeaa49902f940013cc31d2ca62302ad0ebdfc9c61fe413a7776c102707b'}] as const;
const output='replay-witness-evidence';mkdirSync(output,{recursive:true});
const emit=(v:unknown)=>console.log(JSON.stringify(v));
const address=(x:unknown):Hex=>{if(typeof x!=='string'||!/^0x[0-9a-f]{40}$/i.test(x))throw Error('Invalid address');return x.toLowerCase() as Hex;};
const hash=(x:unknown):Hex=>{if(typeof x!=='string'||!/^0x[0-9a-f]{64}$/i.test(x))throw Error('Invalid hash');return x.toLowerCase() as Hex;};
const explain=(e:unknown)=>e instanceof Error?e.message.slice(0,160):'unavailable';
async function inspect(f:typeof fixtures[number]){
 const n=documentedUsdcNetwork(f.domain),urls=[...new Set([...n.urls,...(f.domain===0?['https://1rpc.io/eth','https://eth.llamarpc.com']:['https://base.gateway.tenderly.co'])])];
 let count=0;const deadline=Date.now()+110000;
 async function rpc(url:string,method:string,params:unknown[]){
  if(++count>150||Date.now()>deadline)throw Error('Public diagnostic budget exhausted');
  const id=count,r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method,params}),redirect:'error',signal:AbortSignal.timeout(Math.min(7000,Math.max(1,deadline-Date.now())))});
  if(!r.ok)throw Error('RPC HTTP '+r.status);
  const raw=await r.text();if(raw.length>8000000)throw Error('RPC result exceeds bound');
  const p=JSON.parse(raw);if(p.id!==id||p.jsonrpc!=='2.0'||p.error||!('result'in p)||p.result===null)throw Error('RPC method unavailable');
  return p.result;
 }
 const peers:string[]=[];
 await Promise.all(urls.map(async url=>{try{if(BigInt(await rpc(url,'eth_chainId',[]))===BigInt(n.chainId))peers.push(url);}catch{}}));
 let anchor:{header:ReturnType<typeof reconstructHeader>;parent:ReturnType<typeof reconstructHeader>;tx:any;block:any;parentRaw:any}|undefined;
 for(const url of peers){
  try{
   const tx=await rpc(url,'eth_getTransactionByHash',[f.hash]);
   if(hash(tx.hash)!==f.hash||address(tx.to)!==address(n.messageTransmitter))throw Error('Wrong target');
   const block=await rpc(url,'eth_getBlockByHash',[hash(tx.blockHash),false]),header=reconstructHeader(block);
   const parentRaw=await rpc(url,'eth_getBlockByHash',[header.parentHash,false]),parent=reconstructHeader(parentRaw);
   if(header.hash!==hash(tx.blockHash)||header.height!==BigInt(tx.blockNumber)||parent.hash!==header.parentHash||parent.height+1n!==header.height||!Array.isArray(block.transactions)||block.transactions[Number(BigInt(tx.transactionIndex))]!==f.hash)throw Error('Wrong block ancestry or target index');
   anchor={header,parent,tx,block,parentRaw};break;
  }catch(e){emit({domain:f.domain,host:new URL(url).hostname,anchorError:explain(e),authorization:false});}
 }
 if(!anchor)throw Error('No anchored target');
 const {header,parent,tx,block,parentRaw}=anchor;
 let fullBlock:unknown=null,transactionRootVerified=false;
 for(const url of peers){try{const full=await rpc(url,'eth_getBlockByHash',[header.hash,true]);verifyRpcBlockTransactions(block,full,f.domain);fullBlock=full;transactionRootVerified=true;break;}catch{}}

 const {args:[message,attestation]}=decodeFunctionData({abi:parseAbi(['function receiveMessage(bytes,bytes) returns (bool)']),data:tx.input});
 const {signers}=await recoverCctpxAttestationSigners(message,attestation);
 const nonce=('0x'+message.slice(26,90)) as Hex;
 const nonceSlot=keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'}],[nonce,29n]));
 const slots=[nonceSlot,toHex(4n,{size:32}),'0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc' as Hex,...signers.map(s=>keccak256(encodeAbiParameters([{type:'address'},{type:'uint256'}],[s,6n])))];
 const implementation=f.domain===0?'0xa30c41865729c248067704d4db9f38385cbe1186':'0x7db629f6acc20be49a0a7565c21cc178e9ac21e3';
 const mandatory:WitnessAccess[]=[{address:address(tx.to),slots},{address:address(implementation),slots:[]},{address:address(tx.from),slots:[]},{address:address(block.miner),slots:[]}];
 let hints:WitnessAccess[]=[],traceHost:string|null=null;
 for(const url of peers){
  try{hints=traceAccessHints(await rpc(url,'debug_traceTransaction',[f.hash,{tracer:'prestateTracer',timeout:'10s',tracerConfig:{diffMode:false}}]));traceHost=new URL(url).hostname;break;}
  catch(e){emit({domain:f.domain,host:new URL(url).hostname,traceError:explain(e),authorization:false});}
 }
 const all=normalizeAccesses([...mandatory,...hints]);
 const priority=[...new Set(mandatory.map(a=>a.address))];
 const selected=[...priority.map(address=>all.find(a=>a.address===address)!),...all.filter(a=>!priority.includes(a.address))].slice(0,20).map(a=>({...a,slots:[...new Set([...mandatory.filter(m=>m.address===a.address).flatMap(m=>m.slots),...a.slots])].slice(0,32)}));
 const entries:WitnessEntry[]=[],sources:Record<string,unknown>[]=[],missing:string[]=[];
 const seedDir=process.env.REPLAY_WITNESS_SEED_DIR;
 const seedPath=seedDir?seedDir+'/'+f.domain+'.json':null;
 const seeds=new Map<Hex,WitnessEntry>();
 if(seedPath&&existsSync(seedPath)){
  const data=readFileSync(seedPath,'utf8');if(data.length>32000000)throw Error('Seed artifact size exceeded');
  const seed=JSON.parse(data);
  if(reconstructHeader(seed.block).hash!==header.hash||reconstructHeader(seed.parent).hash!==parent.hash||seed.report.target!==f.hash)throw Error('Wrong seed fixture');
  for(const e of seed.entries as WitnessEntry[]){const p=parseWitnessProof(e.proof);if(seeds.has(p.address))throw Error('Duplicate seed account');verifyReplayAccount(parent.stateRoot,{address:p.address,slots:p.storageProof.map(s=>s.key)},e);seeds.set(p.address,e);}
 }
 const selector={blockHash:parent.hash,requireCanonical:true},number='0x'+parent.height.toString(16);
 for(const a of selected){
  let found=false;
  const seed=seeds.get(a.address);
  if(seed){
   const p=parseWitnessProof(seed.proof),known=new Set(p.storageProof.map(s=>s.key));
   if(a.slots.every(k=>known.has(k))){
    // Re-select exact requested proof subset; the account proof itself is unchanged.
    const raw=seed.proof as {storageProof:{key:string}[]};
    const entry={...seed,proof:{...raw,storageProof:raw.storageProof.filter(s=>a.slots.includes(toHex(BigInt(s.key),{size:32})))}};
    verifyReplayAccount(parent.stateRoot,a,entry);entries.push(entry);sources.push({address:a.address,proofHost:'verified-prior-artifact',codeHost:'verified-prior-artifact'});continue;
   }
  }
  for(const url of peers){
   if(Date.now()>deadline||count>=145)break;
   try{
    let proof:unknown,proofSelector='hash';
    try{proof=await rpc(url,'eth_getProof',[a.address,a.slots,selector]);}catch{proof=await rpc(url,'eth_getProof',[a.address,a.slots,number]);proofSelector='number';}
    // Bytecode can come from a different provider: each candidate is checked against the proven account code hash.
    for(const codeUrl of [url,...peers.filter(p=>p!==url)]){
     if(Date.now()>deadline||count>=145)break;
     try{
      let code:Hex;
      try{code=await rpc(codeUrl,'eth_getCode',[a.address,selector]);}catch{code=await rpc(codeUrl,'eth_getCode',[a.address,number]);}
      const entry={proof,code};verifyReplayAccount(parent.stateRoot,a,entry);entries.push(entry);
      sources.push({address:a.address,proofHost:new URL(url).hostname,codeHost:new URL(codeUrl).hostname,proofSelector});found=true;break;
     }catch{}
    }
    if(found)break;
   }catch{}
  }
  if(!found)missing.push(a.address);
 }
 const verifiedSelected=missing.length===0&&selected.length>0&&verifyReplayBundle(parent.stateRoot,selected,entries).verifiedAgainstSuppliedRoot;
 const report={domain:f.domain,target:f.hash,blockHash:header.hash,parentHash:parent.hash,parentStateRoot:parent.stateRoot,targetIndex:Number(BigInt(tx.transactionIndex)),transactionRootVerified,traceHost,hintAccounts:all.length,hintSlots:all.reduce((n,a)=>n+a.slots.length,0),selectedAccounts:selected.length,verifiedAccounts:entries.length,reusedAccounts:sources.filter(s=>s.proofHost==='verified-prior-artifact').length,missing,selectedSlots:selected.reduce((n,a)=>n+a.slots.length,0),verifiedSelected,requests:count,accessCompletenessVerified:false,consensusAuthenticated:false,executionReplayed:false,authorization:false};
 writeFileSync(output+'/'+f.domain+'.json',JSON.stringify({report,block,fullBlock,parent:parentRaw,selected,entries,sources},null,2));emit(report);
}
async function main(){for(const f of fixtures){try{await inspect(f);}catch(e){emit({domain:f.domain,error:explain(e),authorization:false});}}}
main().catch(()=>{process.exitCode=1;});
