import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeFunctionData,type Hex,type EIP1193Provider} from 'viem';
import {matchReservedBurn,readBurnReservation,scanReservedBurn} from '../src/protocol/testnetBurnRecovery';
import {createTestnetSubmissionBoundary,TESTNET_MESSENGER,TESTNET_USDC} from '../src/protocol/testnetSubmissionBoundary';
import {directBurnAbi} from '../src/protocol/usdcV2Intent';
const wallet=('0x'+'1'.repeat(40)) as Hex;
const word=(x:string)=>('0x'+x.padStart(64,'0')) as Hex;
const hash=(n:number)=>('0x'+n.toString(16).padStart(64,'0')) as Hex;
const data=encodeFunctionData({abi:directBurnAbi,args:[1000000n,0,word(wallet.slice(2)),TESTNET_USDC,word('0'),20n,1000]});
const intent=JSON.stringify({asset:'USDC',source:6,destination:0,wallet,recipient:wallet,amount:'1',speed:'FAST'});
const reservation={version:1 as const,wallet,target:TESTNET_MESSENGER,data,nonce:17,anchor:'10',anchorHash:hash(10),intent};
const tx={from:wallet,to:TESTNET_MESSENGER,input:data,nonce:17,value:0n,hash:hash(123),blockNumber:11n,blockHash:hash(11)};
const storage=()=>{const map=new Map<string,string>();return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}}};
test('reservation is bound to the exact intent and calldata, not merely a wallet address',()=>{
 const s=storage();s.setItem('circle-testnet-intent:id',intent);s.setItem('circle-testnet-burn-reservation:id',JSON.stringify(reservation));
 assert.equal(readBurnReservation(s,'id')?.expected.amount,1000000n);
 s.setItem('circle-testnet-intent:id',intent.replace('"amount":"1"','"amount":"2"'));
 assert.throws(()=>readBurnReservation(s,'id'),/changed/);
});
test('only exact finalized-range source candidate identity can match',()=>{
 assert.equal(matchReservedBurn(reservation,tx),true);
 for(const change of [{nonce:18},{from:'0x'+'2'.repeat(40)},{to:TESTNET_USDC},{input:'0x1234' as Hex},{value:1n},{blockNumber:10n},{blockNumber:null},{blockHash:null}])assert.equal(matchReservedBurn(reservation,{...tx,...change}),false);
});
test('scan ignores other nonce candidates, returns only a matching reserved transaction',async()=>{
 const s=storage(),calls:bigint[]=[];
 const r=await scanReservedBurn(s,'id',reservation,'identity',2000n,{block:async n=>({number:n,hash:hash(Number(n))}),logs:async (from)=>{calls.push(from);return [{transactionHash:hash(122)},{transactionHash:hash(123)}]},tx:async h=>h===hash(123)?tx:{...tx,hash:h,nonce:16}});
 assert.equal(r.candidate,hash(123));assert.deepEqual(calls,[11n]);assert.equal(s.getItem('circle-testnet-burn-scan:id'),null);
});
test('scan is bounded and resumes only a canonical finalized checkpoint',async()=>{
 const s=storage(),calls:bigint[]=[];
 const reader={block:async(n:bigint)=>({number:n,hash:hash(Number(n))}),logs:async(from:bigint)=>{calls.push(from);return [];},tx:async()=>tx};
 const first=await scanReservedBurn(s,'id',reservation,'identity',9000n,reader);assert.equal(first.candidate,undefined);assert.equal(first.nextBlock,4011n);assert.deepEqual(calls,[11n,1011n,2011n,3011n]);
 calls.length=0;await scanReservedBurn(s,'id',reservation,'identity',9000n,reader);assert.equal(calls[0],4011n);
 calls.length=0;await scanReservedBurn(s,'id',reservation,'changed',9000n,reader);assert.equal(calls[0],11n);
 await assert.rejects(scanReservedBurn(s,'id',reservation,'identity',9000n,{...reader,block:async n=>({number:n,hash:hash(0)})}),/anchor/);
});
test('source reservation precedes raw burn and blocks it when persistence fails',async()=>{
 for(const failure of [false,true]){
  const calls:string[]=[];
  const raw={request:async({method}:{method:string})=>{if(method==='eth_chainId')return '0x14a34';if(method==='eth_accounts')return [wallet];if(method==='eth_sendTransaction'){calls.push('send');return hash(123);}throw Error('unexpected');}} as unknown as EIP1193Provider;
  const boundary=createTestnetSubmissionBoundary(raw,{wallet,amount:1000000n,speed:'FAST'},{attestation:async()=>{throw Error('unexpected')},reserveMint:()=>{throw Error('unexpected')},reserveBurn:async (actual)=>{assert.equal(actual.input,data);calls.push('reserve');if(failure)throw Error('storage unavailable');},record:()=>{calls.push('record');}});
  boundary.activate();
  const result=boundary.provider.request({method:'eth_sendTransaction',params:[{from:wallet,to:TESTNET_MESSENGER,data}]});
  if(failure){await assert.rejects(result,/storage unavailable/);boundary.close();assert.equal(boundary.closedWithoutBurn(),true);assert.deepEqual(calls,['reserve']);}
  else {await result;boundary.close();assert.equal(boundary.closedWithoutBurn(),false);assert.deepEqual(calls,['reserve','send','record']);}
 }
});
