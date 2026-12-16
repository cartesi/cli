---
"@cartesi/cli": patch
---

DEVCLI-8: `cartesi withdraw --account` and the library's `withdraw` now recover a balance seeded in the template's accounts drive, such as a genesis allocation, from an application foreclosed before its first finalized epoch. They prove the template machine, whose hash the Application contract checks the proofs against until an epoch is finalized. Before, they stopped with "No finalized epoch, there are no funds to withdraw", and the `--proof-file` hint to run `--account` first led back to that refusal.
