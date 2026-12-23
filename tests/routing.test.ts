import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectRoute } from '../src/protocol/routing.ts';
import { usdcV2Domains, legacyOnlyDomains } from '../src/protocol/registry.ts';
const domains=[...usdcV2Domains,...legacyOnlyDomains].map(n=>n.domain);
test('domain identifiers unique',()=>assert.equal(new Set(domains).size,domains.length));
test('all domain pairs fail closed and choose expected protocol',()=>{
 for(const s of domains) for(const d of domains){
  const r=selectRoute('USDC',s,d);
  assert.equal(r.executionEnabled,false);
  assert.equal(r.protocol,s===d||d===4?null:s===4?'CCTP_V1':'CCTP_V2');
  const e=selectRoute('EURC',s,d);
  assert.equal(e.executionEnabled,false);
  assert.equal(e.fast,false); // candidate is not verified fast capability
  if(e.protocol==='CCTPX')assert.match(e.reason,/live token registry/);
  assert.equal(e.protocol,s!==d&&[0,1,2,3,6,7,14,19,21,26].includes(s)&&[0,1,2,3,6,7,14,19,21,26].includes(d)?'CCTPX':null);
 }
});
test('unknown domains rejected',()=>{assert.equal(selectRoute('USDC',999,0).protocol,null);assert.equal(selectRoute('USDC',0,999).protocol,null);});
test('Arc standard transfer candidate',()=>assert.equal(selectRoute('USDC',26,0).fast,false));
test('USYC-only BNB excluded from USDC and Noble cannot use V2',()=>{assert.equal(selectRoute('USDC',17,0).protocol,null);assert.equal(selectRoute('USDC',0,17).protocol,null);assert.equal(selectRoute('USDC',4,0).fast,false);});
