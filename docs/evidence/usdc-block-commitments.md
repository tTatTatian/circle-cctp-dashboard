# Stages 5.381–5.384: historical block evidence
- 5.381: expand public archive endpoint discovery and verify nonce, attester threshold, membership mapping and proxy implementation storage at both block boundaries; verify implementation account code hash and bytecode against the previously reviewed runtime fingerprint.
- 5.382: reconstruct modern EVM block header RLP and verify its hash and parent linkage. Supported optional fields are explicitly ordered; unknown forks fail closed on mismatch.
- 5.383: reconstruct the ordered receipt trie (EIP-2718, modern OP Stack post-Canyon deposit receipts) and compare with the header receipts root. Bind RPC metadata to transaction index and block before comparing.
- 5.384: if a raw block is available, independently reconstruct its ordered transaction trie and verify every transaction hash and the root.
Specifications: https://eips.ethereum.org/EIPS/eip-2718 and https://specs.optimism.io/protocol/deposits.html.
These are read-only diagnostic modules, not consensus verification and not EVM execution. Even matching all commitments does not prove the header belongs to the finalized chain or that any specific transaction's intra-block prestate is correct. No journal advancement or mainnet execution is authorized. Live results and CI must be recorded separately.
