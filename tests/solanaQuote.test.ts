import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crossEcosystemQuoteRoute,solanaQuoteProvider,withAddress} from '../src/protocol/solanaWallet';
const evm='0x'+'1'.repeat(40),sol='So11111111111111111111111111111111111111112';
test('cross-ecosystem previews bind correct chain and recipient to supported forwarding destinations',()=>{
 assert.deepEqual(crossEcosystemQuoteRoute(5,6,evm),{from:'Solana',to:'Base',recipientAddress:evm,fast:true,executionEnabled:false});
 assert.deepEqual(crossEcosystemQuoteRoute(6,5,sol),{from:'Base',to:'Solana',recipientAddress:sol,fast:true,executionEnabled:false});
 for(const args of [[5,5,sol],[5,9,evm],[6,0,evm],[5,6,sol],[6,5,evm],[6,5,'11111111111111111111111111111111']] as const)assert.throws(()=>crossEcosystemQuoteRoute(...args));
});
test('Solana source wallet can connect for estimate but never signs through either wrapper',async()=>{
 let signed=0;const wallet={isConnected:true,publicKey:{toString:()=>sol},connect:async()=>({publicKey:{toString:()=>sol}}),disconnect:async()=>{},signTransaction:async()=>{signed++;return null}};
 const p=solanaQuoteProvider(withAddress(wallet));assert.equal((await p.connect()).address,sol);
 await assert.rejects(p.signTransaction({} as never),/prohibited/);await assert.rejects(p.disconnect(),/prohibited/);assert.equal(signed,0);
});
