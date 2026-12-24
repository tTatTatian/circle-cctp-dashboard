import {getAddress,type Hex} from 'viem';
type Reservation={version:1;wallet:string;domain:number;nonce:Hex;sourceTx:Hex;createdAt:number;destinationTx?:Hex};
const validHash=(v:string)=>/^0x[0-9a-fA-F]{64}$/.test(v);
export async function withEurcRedemptionReservation<T>(input:{wallet:string;domain:number;nonce:Hex;sourceTx:Hex},submit:(recordHash:(hash:Hex)=>void)=>Promise<T>):Promise<T>{
 if(![0,6].includes(input.domain)||!validHash(input.nonce)||!validHash(input.sourceTx))throw Error('Invalid redemption identity');
 const wallet=getAddress(input.wallet);
 const key='circle-eurc-redemption-v1:'+input.domain+':'+input.nonce.toLowerCase();
 if(!navigator.locks)throw Error('Exclusive browser lock unavailable');
 return navigator.locks.request(key,{mode:'exclusive',ifAvailable:true},async lock=>{
 if(!lock)throw Error('Redemption already in progress');
 if(localStorage.getItem(key)!==null)throw Error('Existing redemption reservation; reconcile before another submission');
 const reservation:Reservation={version:1,wallet,domain:input.domain,nonce:input.nonce,sourceTx:input.sourceTx,createdAt:Date.now()};
 const raw=JSON.stringify(reservation);
 localStorage.setItem(key,raw);
 if(localStorage.getItem(key)!==raw)throw Error('Reservation persistence failed');
 return submit(hash=>{
 if(!validHash(hash)||localStorage.getItem(key)!==raw)throw Error('Invalid hash or reservation changed');
 localStorage.setItem(key,JSON.stringify({...reservation,destinationTx:hash}));
 });
 });
}
// Unknown submissions retain their reservation even on errors. No automatic clearing.
// Caller must independently verify fresh nonce, calldata and wallet before signing.
// This primitive does not itself authorize or submit transactions.
