const readMethods=new Set(['eth_chainId','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getBlockByNumber','eth_getCode','eth_getStorageAt','eth_call','eth_getLogs','eth_blockNumber']);
export function archiveEndpoint(value:string|undefined,chain:'base'|'ethereum'){
 if(!value)throw Error('Required archive endpoint is not configured');
 let url:URL;try{url=new URL(value);}catch{throw Error('Invalid archive endpoint');}
 const host=url.hostname.toLowerCase();
 if(url.protocol!=='https:'||url.port||url.username||url.password||url.search||url.hash||!/^\/[A-Za-z0-9_-]{12,}$/.test(url.pathname)||!(host===chain+'-mainnet.core.chainstack.com'||host.endsWith('.p2pify.com')||host.endsWith('.chainstacklabs.com')))throw Error('Expected HTTPS key-protected Chainstack archive endpoint');
 return url.href;
}
export function archiveRequestAllowed(method:string,params:unknown){
 if(readMethods.has(method))return true;
 if(method==='eth_getProof'){
  if(!Array.isArray(params)||params.length!==3||typeof params[0]!=='string'||!/^0x[0-9a-f]{40}$/i.test(params[0])||!Array.isArray(params[1])||params[1].length>32||params[1].some(x=>typeof x!=='string'||!/^0x[0-9a-f]{64}$/i.test(x)))return false;
  const s=params[2];if(typeof s==='string')return /^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(s);
  if(!s||typeof s!=='object'||Array.isArray(s))return false;
  const v=s as Record<string,unknown>;return Object.keys(v).length===2&&typeof v.blockHash==='string'&&/^0x[0-9a-f]{64}$/i.test(v.blockHash)&&v.requireCanonical===true;
 }
 if(method!=='debug_traceTransaction'||!Array.isArray(params)||params.length!==2||typeof params[0]!=='string'||!/^0x[0-9a-f]{64}$/i.test(params[0])||!params[1]||typeof params[1]!=='object')return false;
 const config=params[1] as Record<string,unknown>;
 if(config.timeout!=='10s'||Object.keys(config).some(k=>!['tracer','timeout','tracerConfig'].includes(k)))return false;
 if(config.tracer==='callTracer')return config.tracerConfig===undefined;
 const tc=config.tracerConfig as Record<string,unknown>|undefined;
 return config.tracer==='prestateTracer'&&!!tc&&Object.keys(tc).length===1&&typeof tc.diffMode==='boolean';
}
export function readOnlyArchiveRequest(url:string,limit=180,fetcher:typeof fetch=fetch){
 let count=0;
 return async ({method,params}:{method:string;params?:unknown})=>{
  if(!archiveRequestAllowed(method,params))throw Error('Archive RPC method prohibited');
  const id=++count;if(id>limit)throw Error('Archive diagnostic request budget exhausted');
  let response:Response;
  try{response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method,params:params??[]}),redirect:'error',signal:AbortSignal.timeout(20000)});}
  catch{throw Error('Archive RPC unavailable');}
  if(!response.ok)throw Error('Archive RPC HTTP '+response.status);
  const raw=await response.text();
  if(raw.length>16000000)throw Error('Archive response exceeds bound');
  let payload;try{payload=JSON.parse(raw);}catch{throw Error('Archive RPC response invalid');}
  if(payload?.jsonrpc!=='2.0'||payload.id!==id||payload.error||!('result' in payload))throw Error('Archive RPC response unavailable');
  return payload.result;
 };
}
