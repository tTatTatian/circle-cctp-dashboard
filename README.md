# Circle CCTP Dashboard

Non-custodial cross-chain transfer dashboard for USDC and EURC.

## Architecture
- USDC CCTP V2 preferred; V1 only where both endpoints support it and the protocol remains operational.
- EURC Base/Ethereum via separately verified native contracts.
- Route registry must validate asset, protocol, domains, contracts and current availability before enabling transfers.
- Chain-specific wallet adapters; Circle Agent Wallet optional, with explicit authorization and spending policies.
- Persist transfer identifiers and recover attestations after restart.

## Safety
No private keys or credentials in this public repository. No live execution until contract verification, simulations and integration tests pass. Never automatically downgrade a submitted transfer to another protocol.

## Status
Planning and initialization. No live transfer functionality yet.

Reference: https://developers.circle.com/cctp
