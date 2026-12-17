---
"@cartesi/cli": patch
---

DEVCLI-1: `cartesi run --fork-url`, `cartesi send --rpc-url` and `cartesi deposit --rpc-url` no longer print the path or query of the RPC URL, which may hold the provider's API key, when the provider fails a request. The error shows only the scheme, host and port of the URL. A URL that isn't http(s) is refused before any request, without being printed. The library's `configureFork` and `run` throw the same redacted error, and its `send` and `deposit*` refuse such a URL too.
