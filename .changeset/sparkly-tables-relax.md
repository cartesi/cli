---
"@cartesi/cli": minor
---

New `cartesi accounts [role]` command: shows which account each role will sign with once your `CARTESI_*` variables and `cartesi.toml` are applied, so a leftover variable in your shell can't silently change the signer. For each role it lists the address, where it comes from (default devnet account, environment variable or `cartesi.toml`) and whether the CLI funds it, without a running environment. With a role such as `guardian`, `node` or `prt.<label>` it prints only the address, for scripts, e.g. `cast balance $(cartesi accounts guardian)`. `--json` is supported.
