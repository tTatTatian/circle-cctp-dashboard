import {getAddress} from 'viem';
export const mainnetEurcTokenId='0x6ca9e29fa53becc29becaf4a90b9ca7a995ad4d2234880da13ca38c657fb241c';
const observed:Readonly<Record<number,string>>={0:'0x1abaea1f7c830bd89acc67ec4af516284b1bc33c',1:'0xc891eb4cbdeff6e073e859e987815ed1505c2acd',6:'0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42',14:'0x1c60ba0a0ed1019e8eb035e6daf4155a5ce2380b',21:'0x7956db5b0e49d12cf9f1216bbb8f60e2d719a63f',26:'0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1'};
type Deployment={tokenId:string;domainId:number;tokenAddress:string;tokenManagerAddress:string;enabled:boolean;decimals:number};
type Token={tokenId:string;symbol:string;decimals:number;deployments:Deployment[]};
export async function fetchMainnetEurcRegistry(source:number,destination:number){
 if(source===destination||!observed[source]||!observed[destination])throw new Error('Unverified EURC route');
 const response=await fetch('https://iris-api.circle.com/v2/cctpx/tokens?tokenid='+mainnetEurcTokenId,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error('Circle registry unavailable');
 const payload=await response.json() as {data:Token[]};
 if(!Array.isArray(payload.data))throw new Error('Invalid registry');
 const matches=payload.data.filter(t=>t.symbol==='EURC');
 if(matches.length!==1)throw new Error('EURC missing or ambiguous');
 const t=matches[0];
 if(t.tokenId!==mainnetEurcTokenId||t.decimals!==6||!Array.isArray(t.deployments))throw new Error('EURC identity changed');
 const deployments=[source,destination].map(domain=>{
 const ds=t.deployments.filter(d=>d.domainId===domain);
 if(ds.length!==1)throw new Error('Ambiguous deployment');
 const d=ds[0];
 if(d.enabled!==true||d.tokenId!==t.tokenId||d.decimals!==6||getAddress(d.tokenAddress)!==getAddress(observed[domain])||getAddress(d.tokenManagerAddress)!==getAddress('0x8c27579e24f9f19d96724e19fc059dacd1469e10'))throw new Error('EURC deployment changed');
 return d;
 });
 return {tokenId:t.tokenId,decimals:6,deployments,executionAuthorized:false as const};
}
// Observed identity: CI run 49804381403. First-page absence fails closed.
// Registry evidence is not deployed bytecode verification.
