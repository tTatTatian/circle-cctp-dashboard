# Independent historical execution verification
Current dRPC observations on domains 0 and 6 are corroboration candidates only.
## Acceptance criteria
- Authenticate finalized block headers and parent state root using a trusted consensus anchor appropriate to Ethereum or Base.
- Verify account and storage witnesses against the parent state root, including all dynamically accessed state and bytecode.
- Replay the ordered block transactions with chain-specific fork rules, including Base deposit/system transactions and fee semantics.
- Match the resulting state and receipt roots to the authenticated header.
- Bind the target transaction index, exact calldata, receipt, nonce transition, historical attester threshold and signer membership.
- Reject missing witnesses, unsupported forks, root mismatches or incomplete replay.
## Constraints
Public RPC trace output and debug_traceBlockByNumber are not independent replay. eth_getProof at block boundaries alone cannot prove intra-block prestate. A local replay engine with authenticated witnesses is a candidate approach, not implemented or validated here. No paid RPC or execution authorization is assumed. Keep settlement disabled until the chosen trust policy is implemented and tested.
