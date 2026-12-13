// Source: https://developers.circle.com/cctp/references/contract-addresses
// Documentation snapshot checked 2026-12-13; not a runtime-verified allowlist.
const standard={tokenMessenger:'0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d',messageTransmitter:'0x81D40F21F12A8F0E3252Bccb954D722d4c464B64',tokenMinter:'0xfd78EE919681417d192449715b2594ab58f5D002'} as const;
const edge={tokenMessenger:'0x98706A006bc632Df31CAdFCBD43F38887ce2ca5c',messageTransmitter:'0x5b61381Fc9e58E70EfC13a4A97516997019198ee',tokenMinter:'0x338Dfd607855BeEc17f33e539Ac2479853cC8384'} as const;
const domains=new Set([0,1,2,3,6,7,10,11,12,13,14,15,16,18,19,21,22,26,28,29,30,31,32,33,37]);
export function documentedMainnetContracts(domain:number){
 if(!domains.has(domain))throw new Error('No documented EVM contract mapping');
 return {...(domain===28?edge:standard),domain,environment:'mainnet' as const,executionEnabled:false as const};
}
