import {getAddress,keccak256,encodeAbiParameters,type Address,type Hex} from 'viem';
import {cctpxServiceAddresses} from './cctpxDecoder';
type Call={from:Address;to:Address;input:Hex};
const addr=(value:unknown):Address=>{
 if(typeof value!=='string'||!/^0x[0-9a-f]{40}$/i.test(value))throw Error('Invalid call trace address');
 return getAddress(value.toLowerCase());
};
const data=(value:unknown):Hex=>{
 if(typeof value!=='string'||!/^0x(?:[0-9a-f]{2})*$/i.test(value))throw Error('Invalid call trace calldata');
 return value.toLowerCase() as Hex;
};
function object(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid call trace frame');
 return value as Record<string,unknown>;
}
export function sourceCallHash(call:Call){
 return keccak256(encodeAbiParameters([{type:'address'},{type:'address'},{type:'bytes'}],[call.from,call.to,call.input]));
}
// Settlement evidence only: require the exact recorded smart-account caller,
// not the bundler, outer EOA or an inferred wallet. Never authorizes signing.
export function extractCctpxWalletCall(trace:unknown,outer:{from:string;to:string|null;input:Hex},wallet:string,environment:keyof typeof cctpxServiceAddresses):Call{
 const root=object(trace);
 if(root.type!=='CALL'||root.error!==undefined||root.revertReason!==undefined||addr(root.from)!==addr(outer.from)||addr(root.to)!==addr(outer.to)||data(root.input)!==data(outer.input))throw Error('Source trace root does not match canonical transaction');
 const service=addr(cctpxServiceAddresses[environment]);
 const matches:Call[]=[];let visited=0;
 function visit(value:unknown,depth:number){
  if(++visited>10000||depth>64)throw Error('Source call trace exceeds bounds');
  const frame=object(value);
  if(typeof frame.type!=='string'||!['CALL','DELEGATECALL','STATICCALL','CALLCODE','CREATE','CREATE2','SELFDESTRUCT'].includes(frame.type))throw Error('Unsupported call trace frame');
  if(frame.error!==undefined||frame.revertReason!==undefined)return;
  if(frame.type==='CALL'&&addr(frame.to)===service)matches.push({from:addr(frame.from),to:service,input:data(frame.input)});
  if(frame.calls!==undefined){
   if(!Array.isArray(frame.calls))throw Error('Invalid child call trace');
   for(const child of frame.calls)visit(child,depth+1);
  }
 }
 visit(root,0);
 if(matches.length!==1||matches[0].from!==addr(wallet))throw Error('No unique successful CCTPx call from recorded smart account');
 return matches[0];
}
