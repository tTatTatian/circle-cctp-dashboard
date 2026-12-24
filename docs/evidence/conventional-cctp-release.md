# Conventional CCTP V2 release — Stage 5.401

User-approved policy: release standard and fast together, for native USDC between Base (domain 6, chain 8453) and Ethereum (domain 0, chain 1), direct self-recipient only. Other routes, CCTPx, V1 and WETH remain unchanged. No arbitrary app amount ceiling; source balance, Circle per-message limit, Fast allowance, max fee, gas and wallet approval still apply.

The conventional path does not claim consensus-authenticated historical replay or independent archive witness verification. It uses hardcoded documented Circle addresses, live cross-chain contract mapping and matching bytecode/proxy implementation fingerprints, two independent RPC hosts for critical observations, exact allowance and burn/mint calldata, wallet account and chain verification, Circle Iris attestation bound to source receipt and reviewed intent, current on-chain attester signature verification, nonce checking, simulated mint, and dual receipt verification with exact USDC delivery. The browser lock and durable wallet nonce reservation prohibit repeating ambiguous requests. Unknown hashes can be attached only after matching the exact reserved transaction on both RPCs. Reverted burns require finalized evidence; a reverted mint is retried only after finalized revert and unused message nonce.

The conventional history is separately labeled and does not manufacture strict historical release evidence. It is local to the browser; clearing browser storage or using another browser/device is not covered by the local duplicate protection. User wallet confirmations are required for individual approval, burn and mint. A green CI does not constitute an independent security audit or a funded mainnet test. A fast request may be delayed by Circle; destination receipt confirmation is not a guarantee of hard finality. RPC outages/disagreement block sensitive steps. 

References (checked 2026-12-24):
- https://developers.circle.com/cctp/references/contract-addresses
- https://developers.circle.com/stablecoins/usdc-contract-addresses
- https://developers.circle.com/cctp/references/technical-guide
- https://developers.circle.com/api-reference/cctp/all/get-fast-burn-usdc-allowance
