---
"@cartesi/cli": patch
---

DEVCLI-7: `cartesi create <name>` now refuses a non-empty directory instead of overwriting its files, as it did until 2.0.0-alpha.21. `--force`, or `force` in the library's `create`, writes the template anyway. A failed create, such as a branch without the template, exits 1 and removes the directory it created. An existing directory is never removed.
