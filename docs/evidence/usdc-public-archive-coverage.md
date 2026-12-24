# Public USDC archive coverage
Workflow run 51630210777, job 159587355152, 2026-12-24.
Ethereum standard destination fixture: 0x9ce7cf636fa948d58b47f72b914f872c94e6e8bc153f682b95f0dadcc8db85d0.
Base standard destination fixture: 0xdc0e9aeaa49902f940013cc31d2ca62302ad0ebdfc9c61fe413a7776c102707b.

| Domain | Host | Observation |
|---|---|---|
| 0 | ethereum-rpc.publicnode.com | Invalid RPC parameters |
| 0 | eth.drpc.org | Prestate matched; trace, configuration and nonce candidate |
| 0 | mainnet.gateway.tenderly.co | Request exceeds defined limit |
| 6 | base-rpc.publicnode.com | Nonce candidate; trace and configuration unavailable |
| 6 | mainnet.base.org | RPC request failed |
| 6 | base.drpc.org | RPC request failed |

These are fixture-specific observations, not general provider capability guarantees. A successful workflow means diagnostics ran, not that settlement was authenticated. No independent execution proof or authorization established. No paid endpoint required or provisioned by this run.

## Expanded run 51630453666 (job 159588168163)
Both eth.drpc.org and base.drpc.org returned transactionPrestateMatched=true, trace/configuration/nonce candidate. Ethereum Tenderly and Base PublicNode, BlockPI and Tenderly returned nonce candidate but trace/configuration unavailable. Remaining requests failed. Base dRPC success after previous failure demonstrates intermittent availability. No second matching trace provider per chain, no independent execution proof. Do not promote these observations to authenticated settlement.
