import { BridgeKit } from '@circle-fin/bridge-kit';
export function createBridgeKit() { return new BridgeKit(); }
export function validateStablecoinAmount(amount: string): bigint {
 if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/.test(amount)) throw new Error('Enter a positive amount with at most six decimal places');
 const [whole,fraction='']=amount.split('.');
 const units=BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0'));
 if(units<=0n || units>2n**256n-1n) throw new Error('Amount outside supported range');
 return units;
}
// No automatic signing, broadcasting or fallback to another protocol.
// Wallet adapter, verified routes, quote and explicit user confirmation required before execution.
