import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Base,Ethereum} from '@circle-fin/bridge-kit';
import {requireCanonicalRetryConfiguration,requireBoundRetrySteps} from '../src/protocol/cctpxRetryConfiguration';
const original={source:{chain:Base},destination:{chain:Ethereum},config:{transferSpeed:'FAST'}};
test('persisted retry definitions must match the installed SDK, including endpoint and contract metadata',()=>{
 const copied=JSON.parse(JSON.stringify(original));
 assert.equal(requireCanonicalRetryConfiguration(copied,6,0,'FAST').sourceChain,Base);
 for(const change of [{source:{chain:{...Base,rpcEndpoints:['https://untrusted.invalid']}}},{destination:{chain:{...Ethereum,cctp:{...Ethereum.cctp,domain:6}}}},{config:{transferSpeed:'FAST',customFee:{amount:'1'}}},{config:{transferSpeed:'SLOW'}}])assert.throws(()=>requireCanonicalRetryConfiguration({...copied,...change},6,0,'FAST'));
});
test('verified forward polling rejects stale attestation, unknown step and preexisting forward evidence',()=>{
 const verified={message:'0x11',attestation:'0x22'};
 const transfer={name:'transfer',state:'success'};
 const fetch={name:'fetchAttestation',state:'success',data:verified};
 const forward={name:'forward',state:'error'};
 requireBoundRetrySteps([transfer,fetch,forward],verified);
 for(const steps of [[transfer,{...fetch,data:{...verified,attestation:'0x33'}},forward],[transfer,{...fetch,data:{...verified,extra:true}},forward],[transfer,{...forward,data:{transactionHash:'0x123'}}],[transfer,transfer],[{name:'approve',state:'error'},transfer,forward],[transfer,{name:'unknown',state:'error'}]])assert.throws(()=>requireBoundRetrySteps(steps,verified));
});
