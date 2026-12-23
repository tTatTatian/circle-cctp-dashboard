# Core recovery release
- No mainnet execution capability is activated. No live transaction was sent.
- Direct Base → Ethereum EURC local settlement requires two configured public RPC observations on both chains, matching Circle attestation and message, historical destination execution prestate, verified bytecode and exact finalized source/debit and destination delivery. It does not prove consensus independently; RPC availability and honesty are trust assumptions.
- Contract-mediated source transfers, incompatible historical storage layouts, missing traces, unexpected fee policies and missing destination hashes remain blocked. The user's historical contract-mediated fixtures are not direct EOA settlement fixtures.
- Forward-only SDK retry is explicitly selected by the user, requires source/destination/nonce checks and a read-only wallet boundary; no automatic retry or burn is permitted. No actual SDK retry has been executed in this release.
- Interrupted direct source recovery persists only a unique corroborated source hash. Smart-account receipt decoding is not yet supported.
- All 29 official USDC V2 domain candidates remain visible; BNB Smart Chain is USYC-only. Noble remains V1-only. Circle disabled V1 new burns on other chains December 1, 2026; the legacy candidate is not executable. Other non-EVM adapters, Solana mainnet execution and full route certification remain unavailable.
- CI publishes a dependency audit and generated lockfile as evidence; the audit is informational pending remediation, not a security certification. Mainnet execution stays disabled.
