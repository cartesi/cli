---
"@cartesi/cli": minor
---

`cartesi send` and `cartesi deposit` now work with no setup. They default to devnet account 40 (0x9eF6c02FB2ECc446146E05F1fF687a788a8BF76d) instead of account 8, and the CLI tops up its ETH and mints the devnet test tokens (ERC-20, ERC-721, ERC-1155) a deposit needs, so you can test your application's deposit handling right away. Pass `--from` to pick another account. The CLI then neither signs for it nor funds it. The library's `send` and `deposit*` functions do the same. `resolveConnection` also defaults `from` to account 40, which the RPC doesn't sign for, so pass `from` to send your own transactions.
