# Ethereum EURC transmitter storage provenance

Implementation: `0xa30C41865729C248067704d4DB9F38385Cbe1186`

Explorer: https://etherscan.io/address/0xa30c41865729c248067704d4db9f38385cbe1186#code

Explorer reports Exact Match, MessageTransmitterV2, Solidity v0.7.6+commit.7338295f, optimizer enabled with 100000 runs, Istanbul EVM.

Expected runtime keccak256: `0x297080a27a2eac52d1be79af05bfa640a70b9dbc80f68fbb9e8db530e44924fd` (existing deployment fingerprint).

Candidate slots: threshold 4, attester index mapping 6, used nonce mapping 29. Historical trace and boundary checks passed in diagnostic run 50838953046. These are correlations, not compiler-authenticated layout.

Remaining: obtain exact standard JSON input, reproduce deployed runtime accounting for immutable references, extract compiler storageLayout and verify inherited mapping semantics. Do not enable settlement or retry based on this document.
