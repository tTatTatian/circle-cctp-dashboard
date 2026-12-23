import type {BridgeParams} from '@circle-fin/bridge-kit';
import {getAddress} from 'viem';
import {selectRoute,type Asset} from './routing';
import {validateStablecoinAmount} from './bridgeKit';
import {connectBrowserWallet} from './walletQuote';
export const evmSdkChains:Readonly<Partial<Record<number,string>>>=Object.freeze({"0":"Ethereum","1":"Avalanche","2":"Optimism","3":"Arbitrum","6":"Base","7":"Polygon","10":"Unichain","11":"Linea","12":"Codex","13":"Sonic","14":"World_Chain","15":"Monad","16":"Sei","18":"XDC","19":"HyperEVM","21":"Ink","22":"Plume","26":"Arc","28":"Edge","29":"Injective","30":"Morph","31":"Pharos","32":"Cronos","33":"Plasma","37":"X_Layer"});
export function prepareEvmRoute(input:{asset:Asset;source:number;destination:number;amount:string;recipient:string;speed:'FAST'|'SLOW'},adapter:Awaited<ReturnType<typeof connectBrowserWallet>>['adapter']):BridgeParams{
 const route=selectRoute(input.asset,input.source,input.destination);
 const from=evmSdkChains[input.source],to=evmSdkChains[input.destination];
 if(!from||!to||!route.protocol||route.protocol==='CCTP_V1')throw new Error('Unsupported EVM SDK route');
 if(validateStablecoinAmount(input.amount)<=0n)throw new Error('Amount must be positive');
 return {from:{adapter,chain:from as BridgeParams['from']['chain']},to:{adapter,chain:to as BridgeParams['to']['chain'],recipientAddress:getAddress(input.recipient)},amount:input.amount,token:input.asset,config:{transferSpeed:input.speed}};
}
// Preparation only: SDK registry and execution capabilities must be independently verified.
