---
"@cartesi/cli": minor
---

The rollups-node now signs with devnet account 30, and its PRT transactions with account 31, both funded by `cartesi run`. Account 30 also deploys, so it now owns the application instead of account 0. With your own `CARTESI_AUTH_MNEMONIC`, the node keeps its defaults. If you point the node at another chain with `CARTESI_BLOCKCHAIN_HTTP_ENDPOINT`, fund account 30 there, or set `CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX=0` to keep signing with account 0. Devnet accounts 0 to 9 are left to you, except account 1, which the mock paymaster uses until the next SDK release. A `[prt.nodes]` entry can no longer run on devnet accounts 30 to 49. If an environment an earlier CLI left running (e.g. after the CLI was killed) is still up, its node won't start with the new signer. You can run `docker compose -p <project> down --volumes` if necessary, where `<project>` is the `--project-name`, or the folder name by default.
