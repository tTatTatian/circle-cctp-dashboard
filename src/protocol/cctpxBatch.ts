import {getAddress,type EIP1193Provider} from 'viem';
export function classifyBatchStatus(value:unknown){
 if(!value||typeof value!=='object')throw new Error('Invalid batch response');
 const v=value as {status?:unknown;receipts?:unknown};
 if(typeof v.status!=='number'||!Number.isInteger(v.status))throw new Error('Invalid batch status');
 const receipts=Array.isArray(v.receipts)?v.receipts:[];
 const hashes=receipts.map(r=>r?.transactionHash).filter((h):h is string=>typeof h==='string'&&/^0x[0-9a-fA-F]{64}$/.test(h)).map(h=>h.toLowerCase());
 return {status:v.status,hashes:[...new Set(hashes)],decision:v.status===200&&receipts.length>0&&hashes.length===receipts.length?'inspect-receipts':v.status>=100&&v.status<200?'pending':'manual-inspection',replacementAllowed:false as const};
}
export async function inspectWalletBatch(provider:EIP1193Provider,input:{batchId:string;wallet:string;chainId:number}){
 if(!input.batchId.trim())throw new Error('Missing batch ID');
 const accounts=await provider.request({method:'eth_accounts'});
 if(!accounts[0]||getAddress(accounts[0])!==getAddress(input.wallet))throw new Error('Wallet mismatch');
 if(Number(await provider.request({method:'eth_chainId'}))!==input.chainId)throw new Error('Chain mismatch');
 const request=provider.request.bind(provider) as (args:{method:string;params:unknown[]})=>Promise<unknown>;
 return classifyBatchStatus(await request({method:'wallet_getCallsStatus',params:[input.batchId]}));
}
// Batch receipts may include approvals. Never infer the transfer hash from
// receipt order; independently inspect the source contract and transfer event.
