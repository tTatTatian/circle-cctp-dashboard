# Native USDC provenance review — 2026-12-24
RPC diagnostic: https://github.com/tTatTatian/circle-cctp-dashboard/actions/runs/51627317538

| Domain | Block | Implementation | Proxy hash | Implementation hash |
|---|---|---|---|---|
| 0 | 26701430 | 0x43506849D7C04F9138D1A2050bbF3A0c054402dd | 0xd80d4b7c890cb9d6a4893e6b52bc34b56b25335cb13716e0d1d31383e6b41505 | 0xcdfb7d322961af3acae7a8f7ee8b69c205b36f576cc5b077f170c7eb8ecbe3ea |
| 6 | 74694940 | 0x2Ce6311ddAE708829bc0784C967b7d77D19FD779 | 0xa6705a10bb756b5dea144591118be77d7af0c3eee3bf2dfe2583dcb0364fefab | 0x11b75a237997ab8328f65b2d5a55c10f0346d0a175741ed42ddf4f2c66b9e873 |

Address corroboration:
- https://etherscan.io/token/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48?a=0x43506849d7c04f9138d1a2050bbf3a0c054402dd
- https://smarts.md/usdc-base
- https://pacta.wtf/protocols/circle-usdc/

Hashes above are RPC observations, not independently reproduced compiler output. Address corroboration is not runtime authentication. Trusted registry remains empty pending exact runtime comparison and issuer registry review. No settlement or execution authorization.
