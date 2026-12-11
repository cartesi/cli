---
"@cartesi/cli": patch
---

`CARTESI_AUTH_MNEMONIC_FILE` and `CARTESI_PRT_AUTH_MNEMONIC_FILE` set on the host now take effect. Before, the CLI also passed the devnet mnemonic inline, which the rollups-node reads before the file, so the node signed with the devnet accounts and ignored the file.
