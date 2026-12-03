---
"@cartesi/cli": patch
---

fix `cartesi status --json`, which failed with `Do not know how to serialize a BigInt` when an application has a withdrawal config; its bigint fields are now written as decimal strings
