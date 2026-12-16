---
"@cartesi/cli": patch
---

DEVCLI-5: `cartesi send` and `cartesi deposit` now exit 1 instead of reporting success when their transaction reverts, such as after the sender's balance changed or the application was foreclosed. They also refuse a chain where the InputBox or the portal has no code, such as one an older CLI started, where `deposit ether` left the ETH at a code-less address. A deposit refused for its balance, amount or token exits 1 too. The library throws `TransactionRevertedError` or `ContractNotDeployedError`.
