import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
test('runtime audit release gate accepts low only and rejects malformed or moderate+ evidence',()=>{
 const dir=mkdtempSync(join(tmpdir(),'cctp-audit-'));
 try{
 const filename=join(dir,'audit.json');
 function run(severity:string|null){
 const counts={info:0,low:0,moderate:0,high:0,critical:0,total:0} as Record<string,number>;
 if(severity){counts[severity]=1;counts.total=1;}
 writeFileSync(filename,JSON.stringify({metadata:{vulnerabilities:counts},vulnerabilities:severity?{fixture:{severity}}:{}}));
 return spawnSync(process.execPath,['scripts/check-runtime-audit.mjs',filename],{encoding:'utf8'}).status;
 }
 assert.equal(run(null),0);assert.equal(run('low'),0);for(const s of ['moderate','high','critical'])assert.notEqual(run(s),0);
 writeFileSync(filename,'{}');assert.notEqual(spawnSync(process.execPath,['scripts/check-runtime-audit.mjs',filename]).status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
