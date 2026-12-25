# EURC reverse mainnet release evidence — Stage 5.453

Read-only evidence run: https://github.com/tTatTatian/circle-cctp-dashboard/actions/runs/51829153068 (commit b72c08f9289562452b45e44fb3c4eb51fcc42a19).

- Source chain: Ethereum (domain 0); destination: Base (domain 6).
- Standard/Fast × manual/automatic: signed Circle quotes verified, including expiry and exact quote fee-item binding.
- Indexed discovery covered 48,000 finalized Ethereum blocks before finding the successful fixture.
- Source: `0xaaabebba32029a3793162a1a82297fa78d1e6508f84577ddbd4ee067bea473e7`.
- Destination: `0x200391860ea8121d685cb6dccb0cefbc1701c06a7207bca44cc0b2b1b95e70be`.
- Source block hash: `0xf88dd1f2985631717e395f06bdf9acd9bd78f1a23d0c5de7019a778a1cea624c`.
- Destination block hash: `0x26a78eb3404da7372766ac7315defdca3f3a8faf2d54c1a2e15115fb014fe382`.
- Historical settlement verified by the existing independent dRPC and private Chainstack peers on both chains. Three other observed candidates were rejected for unsupported executed intent/fee. No validation was relaxed.
- Existing exact approval, self-recipient, amount, fees, wallet confirmation, chain, nonce, recovery and settlement safeguards are unchanged.
- No new wallet transaction was signed or submitted. Live user-wallet validation remains necessary; protocol and network fees apply. No additional dashboard markup.
