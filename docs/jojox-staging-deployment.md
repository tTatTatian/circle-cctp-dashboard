# Jojox Bridge staging deployment

The original dashboard remains at https://ttattatian.github.io/circle-cctp-dashboard/.
The separately built Jojox interface is served from https://ttattatian.github.io/circle-cctp-dashboard/jojox/.

- Preview source is pinned to tested commit `5a0fb860a3acad22e80c57cf878f5a8e99c747ee` on the `dapp-ui-redesign` branch (preview run 51835296851).
- The Pages workflow builds the original production app first and records its output hashes. It separately checks out, tests and builds the pinned preview, then adds it under `dist/jojox/` and rechecks all original output hashes before publishing.
- Both URLs have the same origin and therefore share browser-local transfer records and recovery locks. Never submit concurrent transfers from both interfaces. Preview uses real mainnet funds, not a sandbox.
- No API credential or private RPC credential is included in either build by this workflow. No Superbridge API/widget is used.
- To update staging, verify a new branch commit and advance the explicit pin in the Pages workflow. To remove staging, revert only the staging workflow addition, leaving the original root build untouched.

Version 2 includes the compact original Jojox design, transfer settings disclosure, isolated activity/tools views, and token-specific recovery shortcut. The branch browser workflow passed before the pin was advanced.
