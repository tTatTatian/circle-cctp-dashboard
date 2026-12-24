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

## Stage 5.395 — authenticated parent-state witness inputs
`replayWitnessBundle.ts` verifies inclusion and exclusion of accounts, storage inclusion/exclusion and bytecode hash against a supplied parent state root. The bounded diagnostic archives raw header/proof/code inputs and source hostnames, allowing later offline verification. It uses the two exact historical settlement fixtures. Trace output, when available, is only an access hint; it cannot certify full block access coverage or intra-block state. Each proof and code candidate may come from different public peers because both are cryptographically bound to the same supplied root. No secret, transaction submission, or paid endpoint is used. The diagnostic intentionally records missing and truncated accesses, and never grants execution authorization. Consensus trust, complete prestate, ordered block execution and root comparison remain mandatory under the current release policy.

The offline artifact reader re-hashes both headers, checks the parent linkage and target identity, reconstructs the transaction trie when complete signed envelopes are captured, and re-verifies each available account witness without RPC. Partial artifacts remain explicitly incomplete and cannot authorize any transfer.

## Stages 5.397–5.398 — cumulative authenticated witness inputs
Reverify and combine the two pinned artifact runs by exact fixture header, parent root, and account/storage proof. The collector reuses previously verified matching entries and spends its bounded public RPC budget on missing inputs. A later failure cannot remove an earlier cryptographically verified item. Merged partial-slot coverage is preserved. Run the accumulator offline with explicit local evidence directories and use the resulting raw proofs as replay inputs. The witness-backed state view rejects reads and writes to unknown accounts or present-account slots, supports nested rollback for known state, and deliberately does not implement account creation, trie mutations or EVM execution. It never signs or submits transactions. The artifact workflow extends retention to 90 days; the pinned initial sources must be downloaded before expiry or replaced by an explicitly verified accumulated artifact. A selected-complete bundle is still not full block coverage and is not release authorization.
