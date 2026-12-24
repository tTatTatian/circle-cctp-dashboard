import {getAddress,type EIP1193Provider,type Hex} from 'viem';
import {simulateImportedEurcRedemption} from './cctpxRedemptionSimulation';
import {withEurcRedemptionReservation} from './cctpxRedemptionReservation';
import type {EurcIntent} from './cctpxIntentBinding';
export const eurcRedemptionExecutionEnabled:boolean=false;
export async function executeImportedEurcRedemption(provider:EIP1193Provider,intent:EurcIntent,sourceTx:Hex,expectedSourceBlock:Hex){
 if(!eurcRedemptionExecutionEnabled)throw Error('EURC redemption execution is not released');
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
 await checkWallet();
 const hash=await provider.request({method:'eth_sendTransaction',params:[{from:wallet,to:fresh.transmitter,data:fresh.calldata,value:'0x0'}]});
 recordHash(hash);
 return {destinationTx:hash,settlementVerified:false as const};
 });
}
// Not exposed to UI. Release requires live simulation, fee policy and reconciliation tests.
