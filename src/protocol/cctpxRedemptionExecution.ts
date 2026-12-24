import {getAddress,toHex,type EIP1193Provider,type Hex} from 'viem';
import {simulateImportedEurcRedemption} from './cctpxRedemptionSimulation';
import {withEurcRedemptionReservation} from './cctpxRedemptionReservation';
import {destinationReceiptClients} from './cctpxDestinationRpc';
import type {EurcIntent} from './cctpxIntentBinding';
export const eurcRedemptionExecutionEnabled:boolean=false;
export async function executeImportedEurcRedemption(provider:EIP1193Provider,intent:EurcIntent,sourceTx:Hex,expectedSourceBlock:Hex,maxNetworkFeeWei:bigint){
 if(!eurcRedemptionExecutionEnabled)throw Error('EURC redemption execution is not released');
 if(maxNetworkFeeWei<=0n)throw Error('Explicit positive network fee limit required');
 const wallet=getAddress(intent.wallet);
 const chainId=intent.destination===0?1:intent.destination===6?8453:0;
 if(!chainId)throw Error('Unsupported destination');
 const checkWallet=async()=>{
 const accounts=await provider.request({method:'eth_accounts'});
 if(!accounts[0]||getAddress(accounts[0])!==wallet||Number(await provider.request({method:'eth_chainId'}))!==chainId)throw Error('Connect original wallet on destination network');
 };
 await checkWallet();
 const initial=await simulateImportedEurcRedemption(intent,sourceTx);
 if(initial.sourceBlock!==expectedSourceBlock)throw Error('Source block changed');
 return withEurcRedemptionReservation({wallet,domain:intent.destination,nonce:initial.nonce,sourceTx},async recordHash=>{
 const fresh=await simulateImportedEurcRedemption(intent,sourceTx);
 if(fresh.sourceBlock!==expectedSourceBlock||fresh.nonce!==initial.nonce||fresh.transmitter!==initial.transmitter||fresh.calldata!==initial.calldata)throw Error('Redemption evidence changed');
 const peers=destinationReceiptClients(intent.destination).clients;
 const fees=await Promise.all(peers.map(async c=>{
 const [gas,price,balance]=await Promise.all([c.estimateGas({account:wallet,to:fresh.transmitter,data:fresh.calldata,value:0n}),c.getGasPrice(),c.getBalance({address:wallet})]);
 return {gas,price,balance};
 }));
 const gas=fees.reduce((m,f)=>f.gas>m?f.gas:m,0n)*120n/100n;
 const gasPrice=fees.reduce((m,f)=>f.price>m?f.price:m,0n)*120n/100n;
 if(gas<=0n||gasPrice<=0n||gas*gasPrice>maxNetworkFeeWei||fees.some(f=>f.balance<gas*gasPrice))throw Error('Redemption gas exceeds reviewed limit or balance');
 // Base L1 data fee is additional; execution stays blocked until separately bounded.
 if(intent.destination===6)throw Error('Base L1 data fee policy not yet verified');
 await checkWallet();
 const hash=await provider.request({method:'eth_sendTransaction',params:[{from:wallet,to:fresh.transmitter,data:fresh.calldata,value:'0x0',gas:toHex(gas),gasPrice:toHex(gasPrice)}]});
 recordHash(hash);
 return {destinationTx:hash,settlementVerified:false as const};
 });
}
// Not exposed to UI. Release requires live simulation, fee policy and reconciliation tests.
