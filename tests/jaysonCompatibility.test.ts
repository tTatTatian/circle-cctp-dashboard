import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import type {AddressInfo} from 'node:net';
const require=createRequire(import.meta.url);
test('Jayson upgrade preserves JSON-RPC and SDK imports',{timeout:5000},async()=>{
 const jayson=require('jayson');
 const server=new jayson.Server({echo(args:unknown[],cb:(error:null,result:unknown)=>void){cb(null,args[0]);},getSlot(_args:unknown[],cb:(error:null,result:number)=>void){cb(null,42);}});
 const http=server.http();
 try{
  await new Promise<void>((resolve,reject)=>{http.once('error',reject);http.listen(0,'127.0.0.1',resolve);});
  const client=jayson.Client.http({hostname:'127.0.0.1',port:(http.address() as AddressInfo).port});
  const response=await new Promise<{result:unknown;id:string}>((resolve,reject)=>client.request('echo',['ok'],(err:Error|null,res:{result:unknown;id:string})=>err?reject(err):resolve(res)));
  assert.equal(response.result,'ok');assert.match(response.id,/^[0-9a-f-]{36}$/);
  assert.equal(typeof require('@coral-xyz/anchor').Program,'function');
  const {PublicKey,Connection}=require('@solana/web3.js');assert.equal(typeof PublicKey,'function');const connection=new Connection('http://127.0.0.1:'+(http.address() as AddressInfo).port);assert.equal(await connection.getSlot(),42);
 }finally{await new Promise<void>(resolve=>http.close(()=>resolve()));}
});
