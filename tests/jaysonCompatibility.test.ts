import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import type {AddressInfo} from 'node:net';
const require=createRequire(import.meta.url);
test('scoped UUID remediation preserves Jayson JSON-RPC and SDK imports',{timeout:5000},async()=>{
 const jayson=require('jayson');
 const req=createRequire(require.resolve('jayson'));
 assert.equal(req('uuid/package.json').version,'11.1.1');
 assert.equal(typeof req('uuid').v4,'function');
 const server=new jayson.Server({echo(args:unknown[],cb:(error:null,result:unknown)=>void){cb(null,args[0]);}});
 const http=server.http();
 try{
  await new Promise<void>((resolve,reject)=>{http.once('error',reject);http.listen(0,'127.0.0.1',resolve);});
  const client=jayson.Client.http({hostname:'127.0.0.1',port:(http.address() as AddressInfo).port});
  const response=await new Promise<{result:unknown;id:string}>((resolve,reject)=>client.request('echo',['ok'],(err:Error|null,res:{result:unknown;id:string})=>err?reject(err):resolve(res)));
  assert.equal(response.result,'ok');assert.match(response.id,/^[0-9a-f-]{36}$/);
  assert.equal(typeof require('@coral-xyz/anchor').Program,'function');
  assert.equal(typeof require('@solana/web3.js').PublicKey,'function');
 }finally{await new Promise<void>(resolve=>http.close(()=>resolve()));}
});
