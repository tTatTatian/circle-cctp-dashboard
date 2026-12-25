# Jojox Bridge staging deployment

The original dashboard remains at https://ttattatian.github.io/circle-cctp-dashboard/.
The separately built Jojox interface is served from https://ttattatian.github.io/circle-cctp-dashboard/jojox/.

- Preview source is pinned to tested commit `53791bcecae4b6b80c182daf285d37687491d145` on the `dapp-ui-redesign` branch (preview run 51833816753).
- The Pages workflow builds the original production app first and records its output hashes. It separately checks out, tests and builds the pinned preview, then adds it under `dist/jojox/` and rechecks all original output hashes before publishing.
- Both URLs have the same origin and therefore share browser-local transfer records and recovery locks. Never submit concurrent transfers from both interfaces. Preview uses real mainnet funds, not a sandbox.
- No API credential or private RPC credential is included in either build by this workflow. No Superbridge API/widget is used.
- To update staging, verify a new branch commit and advance the explicit pin in the Pages workflow. To remove staging, revert only the staging workflow addition, leaving the original root build untouched.
