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
  assert.equal(e.protocol,(s===0&&d===6)||(s===6&&d===0)?'CCTPX':null);
 }
});
test('unknown domains rejected',()=>{assert.equal(selectRoute('USDC',999,0).protocol,null);assert.equal(selectRoute('USDC',0,999).protocol,null);});
test('Arc standard transfer candidate',()=>assert.equal(selectRoute('USDC',26,0).fast,false));
