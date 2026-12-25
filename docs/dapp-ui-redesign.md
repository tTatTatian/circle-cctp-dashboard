# Watchtower Bridge UI redesign
This branch is UI-only. Production GitHub Pages still deploys only from main.
- Original mobile-first design with a network reversal control, amount and token selectors, explicit live route state, speed/delivery controls and dark/light themes.
- Existing direct USDC and EURC review components, wallet confirmations, pending journals, scanners, fee verification, and recovery flows remain in place. No Superbridge API, SDK, widget, or new dependencies.
- Read-only network diagnostics and testnet tools remain accessible.
- Branch preview workflow runs existing tests and builds a portable static artifact. It does not deploy, sign, or authorize transfers.
- Use `npm run dev` locally in an authorized wallet browser for preview; no new wallet transaction is required to inspect the layout.
