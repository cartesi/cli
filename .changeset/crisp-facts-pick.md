---
"@cartesi/cli": patch
---

DEVCLI-2: `cartesi build` now keeps the whole value of a Docker image `ENV` entry that contains `=`, such as `--mode=prod`, a URL with a query string or base64 with its padding, instead of cutting it at its first `=`. Values from the image, `env_file` and `[machine.env]` that contain `$`, `"` or a backtick, or a backslash before one of these, now also reach the machine as written, instead of being read by the machine's shell. A project's template hash changes on its next build if an image `ENV` value contains `=`, or if a value from any of these sources contains `$`, `"`, a backtick or a backslash.
