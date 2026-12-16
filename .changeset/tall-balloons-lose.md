---
"@cartesi/cli": patch
---

DEVCLI-4: `cartesi send` and `cartesi deposit` now refuse malformed input instead of silently changing it: odd-length or invalid hex (`0x1` landed as `0x10`), layer data that isn't whole hex bytes, empty list items (`1,,2` deposited token ID 0), and malformed ABI-encoded integers or bytes. Token IDs and ERC-1155 amounts must be non-negative integers, and no amount can be negative. The library also refuses such layer data and payloads, and string amounts with more decimals than the asset has (token ID `"1.5"` was rounded to 2).
