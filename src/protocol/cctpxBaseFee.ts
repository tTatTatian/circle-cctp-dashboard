import {parseAbi,serializeTransaction,size,type Hex,type PublicClient,type Address} from 'viem';
const oracle='0x420000000000000000000000000000000000000F' as const;
const abi=parseAbi(['function getL1FeeUpperBound(uint256 unsignedTxSize) view returns (uint256)']);
export async function observeBaseRedemptionDataFee(peers:PublicClient[],input:{to:Address;data:Hex;gas:bigint;gasPrice:bigint;nonce:number}){
 if(peers.length!==2||!Number.isSafeInteger(input.nonce)||input.nonce<0||input.gas<=0n||input.gasPrice<=0n)throw Error('Invalid fee observation input');
 const serialized=serializeTransaction({type:'legacy',chainId:8453,to:input.to,data:input.data,gas:input.gas,gasPrice:input.gasPrice,nonce:input.nonce,value:0n});
 const observations=await Promise.all(peers.map(async c=>{
 if(await c.getChainId()!==8453)throw Error('Wrong Base RPC chain');
 const code=await c.getBytecode({address:oracle});
 if(!code||code==='0x')throw Error('Missing Base gas oracle');
 const fee=await c.readContract({address:oracle,abi,functionName:'getL1FeeUpperBound',args:[BigInt(size(serialized))]});
 if(fee<=0n)throw Error('Invalid L1 data fee observation');
 return {code,fee};
 }));
 if(observations[0].code!==observations[1].code)throw Error('Base oracle bytecode disagreement');
 const l1=observations.reduce((m,o)=>o.fee>m?o.fee:m,0n);
 return {l1FeeEstimateWei:l1,l2FeeLimitWei:input.gas*input.gasPrice,estimatedTotalWei:l1+input.gas*input.gasPrice,executionAuthorized:false as const};
}
// Oracle upper bound is for current fee parameters, not a future inclusion-price guarantee.
