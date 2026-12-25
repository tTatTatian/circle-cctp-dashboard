# Jojox Bridge UI redesign
This branch is UI-only. Production GitHub Pages still deploys only from main.
- Original mobile-first design with a network reversal control, amount and token selectors, explicit live route state, speed/delivery controls and dark/light themes.
- Existing direct USDC and EURC review components, wallet confirmations, pending journals, scanners, fee verification, and recovery flows remain in place. No Superbridge API, SDK, widget, or new dependencies.
- Read-only network diagnostics and testnet tools remain accessible.
- Branch preview workflow runs existing tests, builds a portable static artifact, and uses a CI-only headless browser to test mobile and desktop controls. It does not deploy, sign, or authorize transfers.
- Use `npm run dev` locally in an authorized wallet browser for preview; no new wallet transaction is required to inspect the layout.

Staging is hosted at `/circle-cctp-dashboard/jojox/` alongside the original dashboard. Both share the same browser origin and existing journal storage. Mainnet funds are real; avoid simultaneous transfers from two tabs. No new wallet transaction is submitted by CI.

Version 2: compact paired networks and amount panel, explicit selected transfer settings in a disclosure, separate hash-navigation views for activity and tools, lagoon light/dark palette. Existing review/signing and recovery operations remain unchanged; no new protocol integrations.
