// Documentation snapshot; not an execution allowlist.
// https://developers.circle.com/cctp/concepts/supported-chains-and-domains
export const usdcV2Domains = [
  {
    "domain": 0,
    "name": "Ethereum",
    "executionEnabled": false
  },
  {
    "domain": 1,
    "name": "Avalanche",
    "executionEnabled": false
  },
  {
    "domain": 2,
    "name": "OP Mainnet",
    "executionEnabled": false
  },
  {
    "domain": 3,
    "name": "Arbitrum",
    "executionEnabled": false
  },
  {
    "domain": 5,
    "name": "Solana",
    "executionEnabled": false
  },
  {
    "domain": 6,
    "name": "Base",
    "executionEnabled": false
  },
  {
    "domain": 7,
    "name": "Polygon PoS",
    "executionEnabled": false
  },
  {
    "domain": 8,
    "name": "Sui",
    "executionEnabled": false
  },
  {
    "domain": 9,
    "name": "Aptos",
    "executionEnabled": false
  },
  {
    "domain": 10,
    "name": "Unichain",
    "executionEnabled": false
  },
  {
    "domain": 11,
    "name": "Linea",
    "executionEnabled": false
  },
  {
    "domain": 12,
    "name": "Codex",
    "executionEnabled": false
  },
  {
    "domain": 13,
    "name": "Sonic",
    "executionEnabled": false
  },
  {
    "domain": 14,
    "name": "World Chain",
    "executionEnabled": false
  },
  {
    "domain": 15,
    "name": "Monad",
    "executionEnabled": false
  },
  {
    "domain": 16,
    "name": "Sei",
    "executionEnabled": false
  },
  {
    "domain": 18,
    "name": "XDC",
    "executionEnabled": false
  },
  {
    "domain": 19,
    "name": "HyperEVM",
    "executionEnabled": false
  },
  {
    "domain": 21,
    "name": "Ink",
    "executionEnabled": false
  },
  {
    "domain": 22,
    "name": "Plume",
    "executionEnabled": false
  },
  {
    "domain": 25,
    "name": "Starknet",
    "executionEnabled": false
  },
  {
    "domain": 26,
    "name": "Arc",
    "executionEnabled": false
  },
  {
    "domain": 27,
    "name": "Stellar",
    "executionEnabled": false
  },
  {
    "domain": 28,
    "name": "EDGE",
    "executionEnabled": false
  },
  {
    "domain": 29,
    "name": "Injective",
    "executionEnabled": false
  },
  {
    "domain": 30,
    "name": "Morph",
    "executionEnabled": false
  },
  {
    "domain": 31,
    "name": "Pharos",
    "executionEnabled": false
  },
  {
    "domain": 32,
    "name": "Cronos",
    "executionEnabled": false
  },
  {
    "domain": 33,
    "name": "Plasma",
    "executionEnabled": false
  },
  {
    "domain": 37,
    "name": "X Layer",
    "executionEnabled": false
  }
] as const;
export const legacyOnlyDomains = [{domain:4,name:'Noble',executionEnabled:false}] as const;
export const arcMainnet = {domain:26,usdc:'0x3600000000000000000000000000000000000000',tokenMessenger:'0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d',messageTransmitter:'0x81D40F21F12A8F0E3252Bccb954D722d4c464B64',tokenMinter:'0xfd78EE919681417d192449715b2594ab58f5D002',tokenDecimals:6,gasDecimals:18,executionEnabled:false} as const;
// Arc addresses: https://docs.arc.io/arc/references/contract-addresses
