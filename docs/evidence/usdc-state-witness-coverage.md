# Historical state witness availability
Runs 51630857407 and 51631055219.
Base dRPC and Tenderly independently returned account and storage proof data for blocks 74664299 and 74664300.
Parent state root: 0x523bc49e7ec5c8d4b66b6653ef54b9f1ecd7960ce89566a182659397668d8a4d
Settlement state root: 0x311c99e37828b74479ab5e7f5837b4f5bddb8ecb1cb4c30c16f6781f72f7799a
Both report 9 account nodes and storage proof node counts [5,8] and [6,8] respectively. Matching counts and roots do not prove identical or valid witnesses. dRPC failed on the expanded run. All six Ethereum endpoints failed to supply witnesses in the expanded run.
## Cryptographic verification
Run [51631325212](https://github.com/tTatTatian/circle-cctp-dashboard/actions/runs/51631325212), job 159591068530, completed successfully with four verified account/storage witness observations (two heights on each of Base dRPC and Tenderly).
Both providers verified the same nonce mapping slot (0x98cc630607e4da19738135b054d4f96da94ac577f07be3c6f187d8da470711fb) as 0 at the parent and 1 at settlement, and slot 4 as 2 at both heights. Each proof was checked against its supplied block state root.
Ethereum: none of the six tested public endpoints returned historical proofs. The Base proofs do not authenticate the consensus root or establish transaction-index prestate or historical signer membership. Independent execution replay, consensus authentication, and Ethereum witnesses remain unresolved. No execution authorization.
Stage 5.380 read-only diagnostic scope is separate from mainnet release approval; unresolved findings must remain fail-closed.
