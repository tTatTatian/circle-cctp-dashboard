type Gas={blockchain:string;token:string;fees:{fee:string}|null};
const canonical=(name:string)=>{const n=name.toLowerCase().replace(/[^a-z0-9]/g,'');return n==='opmainnet'?'optimism':n==='polygonpos'?'polygon':n;};
function sum(rows:Gas[]){
 if(!rows.length)return 'Unavailable';
 const token=rows[0].token;
 if(!token||rows.some(r=>r.token!==token))return 'Unavailable';
 let total=0n;
 for(const row of rows){const s=row.fees?.fee;if(typeof s!=='string'||!/^\d+(\.\d{1,18})?$/.test(s))return 'Unavailable';const [w,f='']=s.split('.');total+=BigInt(w)*10n**18n+BigInt(f.padEnd(18,'0'));}
 return (total/10n**18n).toString()+'.'+(total%10n**18n).toString().padStart(18,'0').replace(/0+$/,'').padEnd(1,'0')+' '+token;
}
export function FeeSummary({raw,speed='Standard',source='Base_Sepolia',destination='Ethereum_Sepolia'}:{raw:string;speed?:string;source?:string;destination?:string}){
 const data=JSON.parse(raw) as {protocolFees?:{amount:string|null;token:string}[];networkGas?:Gas[]};
 const gas=data.networkGas??[];
 const sourceGas=gas.filter(g=>canonical(g.blockchain)===canonical(source)),destinationGas=gas.filter(g=>canonical(g.blockchain)===canonical(destination));
 const total=sourceGas.length&&destinationGas.length&&sourceGas.length+destinationGas.length===gas.length?sum(gas):'Unavailable';
 return <><dl className="quote-fees"><dt>Speed</dt><dd>{speed}</dd><dt>Protocol fees reported</dt><dd>{Array.isArray(data.protocolFees)?data.protocolFees.length?data.protocolFees.map((f,i)=><div key={i}>{f.amount??'Unavailable'} {f.token}</div>):'None reported':'Unavailable'}</dd><dt>Application fee</dt><dd className="quote-free">0%</dd><dt>Source gas</dt><dd>{sum(sourceGas)}</dd><dt>Destination gas</dt><dd>{sum(destinationGas)}</dd><dt className="quote-total">Total estimated gas</dt><dd className="quote-total">{total}</dd></dl><details className="quote-details"><summary>Advanced technical details</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{raw}</pre></details></>;
}
