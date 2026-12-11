---
"@cartesi/cli": patch
---

On a plain devnet, `cartesi run --prt` now gives a `[prt.nodes]` entry with your own key 10 000 ETH when it has none, instead of failing before the deploy. On a fork it still fails, and now says to fund the account on the forked chain.
