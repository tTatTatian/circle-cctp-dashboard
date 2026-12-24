import {getAddress} from 'viem';
import {documentedMainnetContracts} from './trustedContracts';
// Documentation native USDC addresses + installed Bridge Kit 1.17.7 chain IDs/RPCs.
// https://developers.circle.com/stablecoins/usdc-contract-addresses
// https://developers.circle.com/cctp/references/contract-addresses
// All entries are read-only candidates. No execution or independent RPC quorum.
const entries=[
 {
  "domain": 0,
  "chain": "Ethereum",
  "chainId": 1,
  "token": "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  "urls": [
   "https://ethereum-rpc.publicnode.com",
   "https://eth.drpc.org",
   "https://mainnet.gateway.tenderly.co"
  ]
 },
 {
  "domain": 1,
  "chain": "Avalanche",
  "chainId": 43114,
  "token": "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e",
  "urls": [
   "https://api.avax.network/ext/bc/C/rpc"
  ]
 },
 {
  "domain": 2,
  "chain": "Optimism",
  "chainId": 10,
  "token": "0x0b2c639c533813f4aa9d7837caf62653d097ff85",
  "urls": [
   "https://mainnet.optimism.io"
  ]
 },
 {
  "domain": 3,
  "chain": "Arbitrum",
  "chainId": 42161,
  "token": "0xaf88d065e77c8cc2239327c5edb3a432268e5831",
  "urls": [
   "https://arb1.arbitrum.io/rpc"
  ]
 },
 {
  "domain": 6,
  "chain": "Base",
  "chainId": 8453,
  "token": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  "urls": [
   "https://base-rpc.publicnode.com",
   "https://mainnet.base.org",
   "https://base.drpc.org"
  ]
 },
 {
  "domain": 7,
  "chain": "Polygon",
  "chainId": 137,
  "token": "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
  "urls": [
   "https://polygon.publicnode.com",
   "https://polygon.drpc.org"
  ]
 },
 {
  "domain": 10,
  "chain": "Unichain",
  "chainId": 130,
  "token": "0x078d782b760474a361dda0af3839290b0ef57ad6",
  "urls": [
   "https://mainnet.unichain.org"
  ]
 },
 {
  "domain": 11,
  "chain": "Linea",
  "chainId": 59144,
  "token": "0x176211869ca2b568f2a7d4ee941e073a821ee1ff",
  "urls": [
   "https://rpc.linea.build"
  ]
 },
 {
  "domain": 12,
  "chain": "Codex",
  "chainId": 81224,
  "token": "0xd996633a415985dbd7d6d12f4a4343e31f5037cf",
  "urls": [
   "https://rpc.codex.xyz"
  ]
 },
 {
  "domain": 13,
  "chain": "Sonic",
  "chainId": 146,
  "token": "0x29219dd400f2bf60e5a23d13be72b486d4038894",
  "urls": [
   "https://rpc.soniclabs.com"
  ]
 },
 {
  "domain": 14,
  "chain": "World_Chain",
  "chainId": 480,
  "token": "0x79a02482a880bce3f13e09da970dc34db4cd24d1",
  "urls": [
   "https://worldchain-mainnet.g.alchemy.com/public"
  ]
 },
 {
  "domain": 15,
  "chain": "Monad",
  "chainId": 143,
  "token": "0x754704bc059f8c67012fed69bc8a327a5aafb603",
  "urls": [
   "https://rpc.monad.xyz"
  ]
 },
 {
  "domain": 16,
  "chain": "Sei",
  "chainId": 1329,
  "token": "0xe15fc38f6d8c56af07bbcbe3baf5708a2bf42392",
  "urls": [
   "https://evm-rpc.sei-apis.com"
  ]
 },
 {
  "domain": 18,
  "chain": "XDC",
  "chainId": 50,
  "token": "0xfa2958cb79b0491cc627c1557f441ef849ca8eb1",
  "urls": [
   "https://erpc.xdcrpc.com",
   "https://erpc.xinfin.network",
   "https://earpc.xinfin.network",
   "https://rpc.xdc.org",
   "https://xdc.public-rpc.com/"
  ]
 },
 {
  "domain": 19,
  "chain": "HyperEVM",
  "chainId": 999,
  "token": "0xb88339cb7199b77e23db6e890353e22632ba630f",
  "urls": [
   "https://rpc.hyperliquid.xyz/evm"
  ]
 },
 {
  "domain": 21,
  "chain": "Ink",
  "chainId": 57073,
  "token": "0x2d270e6886d130d724215a266106e6832161eaed",
  "urls": [
   "https://rpc-gel.inkonchain.com",
   "https://rpc-qnd.inkonchain.com"
  ]
 },
 {
  "domain": 22,
  "chain": "Plume",
  "chainId": 98866,
  "token": "0x222365ef19f7947e5484218551b56bb3965aa7af",
  "urls": [
   "https://rpc.plume.org"
  ]
 },
 {
  "domain": 26,
  "chain": "Arc",
  "chainId": 5042,
  "token": "0x3600000000000000000000000000000000000000",
  "urls": [
   "https://rpc.mainnet.arc.io/"
  ]
 },
 {
  "domain": 28,
  "chain": "Edge",
  "chainId": 3343,
  "token": "0x98d2919b9a214e6fa5384ac81e6864ba686ad74c",
  "urls": [
   "https://edge-mainnet.g.alchemy.com/public"
  ]
 },
 {
  "domain": 29,
  "chain": "Injective",
  "chainId": 1776,
  "token": "0xa00c59ff5a080d2b954d0c75e46e22a0c371235a",
  "urls": [
   "https://sentry.evm-rpc.injective.network"
  ]
 },
 {
  "domain": 30,
  "chain": "Morph",
  "chainId": 2818,
  "token": "0xcfb1186f4e93d60e60a8bdd997427d1f33bc372b",
  "urls": [
   "https://rpc.morphl2.io"
  ]
 },
 {
  "domain": 31,
  "chain": "Pharos",
  "chainId": 1672,
  "token": "0xc879c018db60520f4355c26ed1a6d572cdac1815",
  "urls": [
   "https://rpc.pharos.xyz"
  ]
 },
 {
  "domain": 32,
  "chain": "Cronos",
  "chainId": 25,
  "token": "0x3d7f2c478aafdb65542bcb44bceec05849999d2d",
  "urls": [
   "https://evm.cronos.org"
  ]
 },
 {
  "domain": 33,
  "chain": "Plasma",
  "chainId": 9745,
  "token": "0x2d661c89d812261039af9764eceaaee884f5f67f",
  "urls": [
   "https://rpc.plasma.to"
  ]
 },
 {
  "domain": 37,
  "chain": "X_Layer",
  "chainId": 196,
  "token": "0xb6ceceab302e2e4948951ee7843fc24e92933061",
  "urls": [
   "https://xlayerrpc.okx.com"
  ]
 }
] as const;
export const usdcEvmDomains=Object.freeze(entries.map(x=>x.domain));
export function documentedUsdcNetwork(domain:unknown){
 const row=entries.find(x=>x.domain===domain);
 if(!row)throw Error('No documented EVM USDC V2 recovery mapping');
 return {...documentedMainnetContracts(row.domain),domain:row.domain,chain:row.chain,chainId:row.chainId,token:getAddress(row.token),urls:[...row.urls],executionEnabled:false as const};
}
