---
"@cartesi/cli": patch
---

DEVCLI-3: `cartesi send` and `cartesi deposit` now refuse an invalid `--application`, `--from` or `--token`, such as a wrong checksum, a missing `0x` or digit, a name or an empty value, instead of silently using the project's application, the default devnet sender account or the test token. `cartesi foreclose`, `refund` and `withdraw` refuse an empty `--application` too. All-lowercase addresses are still accepted, `cartesi send` names the application it sent to, and the library refuses the same values.
