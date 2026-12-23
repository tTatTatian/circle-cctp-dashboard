import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindSavedTestnetIntent} from '../src/protocol/testnetIntent';
const wallet='0x'+'1'.repeat(40),message='0x'+'0'.repeat(280)+'000003e8'+'0'.repeat(464);
const intent={wallet,recipient:wallet,amount:'1',speed:'FAST',source:6,destination:0,asset:'USDC'};
test('new testnet recovery binds persisted amount, wallet, speed and route; legacy explicitly distinguished',()=>{
 let raw:string|null=null;const storage={getItem:()=>raw,setItem:()=>{}};
 assert.deepEqual(bindSavedTestnetIntent(storage,'id',wallet,1000000n,message),{legacy:true});
 raw=JSON.stringify(intent);assert.deepEqual(bindSavedTestnetIntent(storage,'id',wallet,1000000n,message),{legacy:false});
 for(const change of [{amount:'2'},{wallet:'0x'+'2'.repeat(40)},{speed:'SLOW'},{destination:7},{asset:'EURC'}]){raw=JSON.stringify({...intent,...change});assert.throws(()=>bindSavedTestnetIntent(storage,'id',wallet,1000000n,message));}
 raw='{';assert.throws(()=>bindSavedTestnetIntent(storage,'id',wallet,1000000n,message));
});
