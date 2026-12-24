# Mainnet release batch (5.386–5.394)
5.386: full Electra/Fulu beacon block-body SSZ root verification against the earlier reconstructed header; validator signature/finality verification is a separate requirement.
5.387: exact Base output root claim query at documented L1 dispute game factory and AnchorStateRegistry, at a reported finalized block; absence of an exact game does not disprove a later covering output. Provider responses are not cryptographic consensus authentication.
5.388: try EIP-1898 block-hash selector if historical EIP-1186 proof by height is unavailable. All returned proofs still undergo cryptographic verification.
5.389: independent transaction-index execution replay remains necessary; no proof from traces or block-boundary state alone is promoted.
5.390: route-by-route release inventory and explicit missing evidence report. Automated observations do not register execution capabilities.
5.391–5.394: Standard/Fast/EURC/remaining USDC activation requires the respective route and preceding stage verification and wallet-authorized canaries. No route is enabled by this batch.
Sources: https://ethereum.github.io/consensus-specs/specs/electra/beacon-chain/ ; https://docs.base.org/specifications/reference/base-contracts ; https://specs.optimism.io/experimental/contracts/dispute/dispute-game-factory.html .
