---
"@cartesi/cli": minor
---

The default guardian of the emergency withdrawal is now devnet account 32 (0xcF2d5b3cBb4D7bF04e3F7bFa8e27081B52191f91), funded by `cartesi run`, instead of account 1. `cartesi foreclose` finds it on its own. A script that passes `--account-index 1` no longer signs as the guardian.
