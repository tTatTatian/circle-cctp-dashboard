import {keccak256,type Hex} from 'viem';
const contracts=[
 [1,'0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48','0xd80d4b7c890cb9d6a4893e6b52bc34b56b25335cb13716e0d1d31383e6b41505'],
 [1,'0x43506849D7C04F9138D1A2050bbF3A0c054402dd','0xcdfb7d322961af3acae7a8f7ee8b69c205b36f576cc5b077f170c7eb8ecbe3ea'],
 [8453,'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913','0xa6705a10bb756b5dea144591118be77d7af0c3eee3bf2dfe2583dcb0364fefab'],
 [8453,'0x2Ce6311ddAE708829bc0784C967b7d77D19FD779','0x11b75a237997ab8328f65b2d5a55c10f0346d0a175741ed42ddf4f2c66b9e873']
] as const;
async function main(){
 let failed=false;
 for(const [chain,address,expected] of contracts){
 try{
 const response=await fetch('https://sourcify.dev/server/v2/contract/'+chain+'/'+address+'?fields=runtimeBytecode',{signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!response.ok)throw Error('HTTP '+response.status);
 const result=await response.json();
 const compiled=result.runtimeBytecode?.recompiledBytecode;
 const deployed=result.runtimeBytecode?.onchainBytecode;
 const valid=(v:unknown):v is Hex=>typeof v==='string'&&/^0x(?:[0-9a-f]{2})+$/i.test(v);
 const exact=valid(compiled)&&valid(deployed)&&keccak256(compiled)===expected&&keccak256(deployed)===expected;
 console.log(JSON.stringify({chain,address,runtimeMatch:result.runtimeMatch,exact,expected,compiledHash:valid(compiled)?keccak256(compiled):null,identityAuthenticated:false}));
 if(!exact){
 let transformationMatch=false;
 if(valid(compiled)&&valid(deployed)){
 let reconstructed=compiled.slice(2);
 const allowed=chain===1?(address===contracts[0][1]?[[2143,43]]:[[23411,53]]):[[18391,20],[20106,20]];
 const transforms=result.runtimeBytecode?.transformations;
 const values=result.runtimeBytecode?.transformationValues;
 let acceptable=Array.isArray(transforms)&&transforms.length===allowed.length;
 for(const [offset,length] of allowed){
 const tr=Array.isArray(transforms)?transforms.find((x:any)=>x.offset===offset&&x.type==='replace'&&x.reason===(chain===1?'cborAuxdata':'library')):null;
 const value=tr?(chain===1?values?.cborAuxdata?.[tr.id]:values?.libraries?.[tr.id]):null;
 if(!valid(value)||value.length!==2+length*2||(chain===8453&&value.toLowerCase()!=='0x2d943e25e1859ed786afe4afb2b42e14efac691e')){acceptable=false;continue;}
 if(chain===1&&(offset+length!==reconstructed.length/2||parseInt(reconstructed.slice(-4),16)!==length-2||parseInt(value.slice(-4),16)!==length-2)){acceptable=false;continue;}
 reconstructed=reconstructed.slice(0,offset*2)+value.slice(2)+reconstructed.slice((offset+length)*2);
 }
 const reconstructedHash=keccak256(('0x'+reconstructed) as Hex);
 transformationMatch=acceptable&&reconstructedHash===expected&&keccak256(deployed)===expected;
 console.log(JSON.stringify({chain,address,reconstructedHash,transformationMatch,identityAuthenticated:false}));
 }

 const a=valid(compiled)?compiled.slice(2):'',b=valid(deployed)?deployed.slice(2):'';
 const ranges:{start:number;length:number}[]=[];
 for(let i=0;i<Math.min(a.length,b.length);i+=2){
 if(a.slice(i,i+2)===b.slice(i,i+2))continue;
 const last=ranges.at(-1);
 if(last&&last.start+last.length===i/2)last.length++;else ranges.push({start:i/2,length:1});
 }
 console.log(JSON.stringify({chain,address,deployedHash:valid(deployed)?keccak256(deployed):null,compiledBytes:a.length/2,deployedBytes:b.length/2,differenceRanges:ranges,transformations:result.runtimeBytecode?.transformations??null,transformationValues:result.runtimeBytecode?.transformationValues??null,diagnosticOnly:true}));
 if(!transformationMatch)failed=true;
 }
 }catch(e){failed=true;console.error(chain,address,String(e));}
 }
 // Linked library requires its own independently verified runtime evidence.
 const library='0x2d943e25e1859ed786afe4afb2b42e14efac691e';
 const response=await fetch('https://sourcify.dev/server/v2/contract/8453/'+library+'?fields=runtimeBytecode',{signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!response.ok)throw Error('SignatureChecker lookup HTTP '+response.status);
 const result=await response.json();
 const compiled=result.runtimeBytecode?.recompiledBytecode,deployed=result.runtimeBytecode?.onchainBytecode;
 const valid=(v:unknown):v is Hex=>typeof v==='string'&&/^0x(?:[0-9a-f]{2})+$/i.test(v);
 console.log(JSON.stringify({library,runtimeMatch:result.runtimeMatch,compiledHash:valid(compiled)?keccak256(compiled):null,deployedHash:valid(deployed)?keccak256(deployed):null,transformations:result.runtimeBytecode?.transformations??null,transformationValues:result.runtimeBytecode?.transformationValues??null,identityAuthenticated:false}));
 const tr=result.runtimeBytecode?.transformations;
 const value=result.runtimeBytecode?.transformationValues?.callProtection;
 const reconstructed=valid(compiled)&&compiled.slice(2,4)==='73'&&compiled.slice(4,44)==='0'.repeat(40)&&Array.isArray(tr)&&tr.length===1&&tr[0].type==='replace'&&tr[0].offset===1&&tr[0].reason==='callProtection'&&value===library?('0x'+compiled.slice(2,4)+library.slice(2)+compiled.slice(44)) as Hex:null;
 const expectedLibraryHash='0x150ffd179e8052572b1f2a18fa2f51c387038269a39d4284c83064aa1f41de3f';
 const libraryMatch=!!reconstructed&&valid(deployed)&&keccak256(reconstructed)===expectedLibraryHash&&keccak256(deployed)===expectedLibraryHash;
 console.log(JSON.stringify({library,libraryMatch,identityAuthenticated:false}));
 if(failed||!libraryMatch)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
