# CCTPx deployment provenance

Status: not authorized for automatic recovery.

Independent references:
- https://www.circle.com/blog/make-your-token-interoperable-with-cctp — service, manager resolution, native fee and forwarding flow.
- https://governance.aave.com/t/circle-eur-eurc-on-aave-arc-assessments/25646/3 — EURC architecture and upgrade authority on Arc.
- https://github.com/circlefin/evm-cctp-contracts — underlying CCTP source.

These references establish architecture, not authenticated runtime hashes on Base, Ethereum, Avalanche, World or Ink. For each domain obtain verified deployment source and implementation provenance, compare runtime bytecode including immutable values, and review manager beacon resolution and upgrade authority. Record source references and chain-specific fingerprints before populating the authenticated registry. Never promote observed RPC hashes alone. Keep automatic retry disabled until integration and regression pass.
