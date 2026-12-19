# Base and Ethereum CCTPx verification

Evidence: https://github.com/tTatTatian/circle-cctp-dashboard/actions/runs/50495607096

Both manager proxies reproduced exactly from verified Circle source with solc 0.8.28 and patched service immutable. Both service proxies (script/utils/UUPSProxy.sol:UUPSProxy) reproduced executable bytecode with solc 0.8.25, but not metadata. Service implementation, transmitter proxy and implementation, and manager implementation have exact Sourcify runtime matches on both chains (run 50495113231 and preceding records).

Do not treat metadata-stripped matches as full bytecode identity. Before registering fingerprints, bind each full deployed hash to the reviewed runtime at a canonical block, verify current implementation addresses and delegate dependencies, and preserve the distinction between executable equivalence and exact match. No execution authorization is granted by this record.
