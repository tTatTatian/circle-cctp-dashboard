import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeFunctionData,parseAbi,type Hex} from 'viem';
import {validateRecoveryMint} from '../src/protocol/mainnetRecoverySubmission';
const wallet='0x1111111111111111111111111111111111111111',transmitter='0x2222222222222222222222222222222222222222';
const message='0x1234',attestation='0xabcd';
const abi=parseAbi(['function receiveMessage(bytes,bytes) returns (bool)']);
const data=encodeFunctionData({abi,args:[message,attestation]});
const expected={wallet,transmitter,message,attestation} as const;
const tx={from:wallet,to:transmitter,data,value:'0x0'};
test('exact recovery mint is validation only',()=>{
 assert.equal(validateRecoveryMint(tx,expected).executionAuthorized,false);
});
test('reject altered recovery envelope and calldata',()=>{
 for(const changed of [{...tx,from:transmitter},{...tx,to:wallet},{...tx,value:'0x1'},{...tx,data:encodeFunctionData({abi,args:['0x1235',attestation]})},{...tx,data:encodeFunctionData({abi,args:[message,'0xabce']})},{...tx,data:(data+'00') as Hex},{...tx,data:encodeFunctionData({abi:parseAbi(['function approve(address,uint256) returns (bool)']),args:[transmitter,1n]})}])assert.throws(()=>validateRecoveryMint(changed,expected));
});
