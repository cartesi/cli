# Changelog

## 2.0.0-beta.1

### Minor Changes

- 86f3139: `cartesi build` and `cartesi run` now default to SDK 0.12.0-beta.1, which carries rollups-node 2.0.0-beta.1, Dave v3.0.0-beta.1, cartesi-machine 0.23 and the Lua PRT node that `type = "crisium"` runs
- 4b76c0d: Require cartesi-machine 0.23. Machines stored by 0.22 can't be loaded by 0.23, and the rollups-node and Dave generation the sdk now ships refuses them: rebuild and redeploy every application. `cartesi doctor` applies the same range.
- 6130a5c: the contract addresses and ABIs now come from rollups-contracts and dave v3.0.0-beta.1, through wagmi-plugin 1.0.0-alpha.10: every address moves, the devnet ones included, so applications deployed on the previous generation must be rebuilt on cartesi-machine 0.23 and redeployed, and the devnet state the sdk ships moves with them
- 3dd0e15: export the `[prt]` configuration types from the library: `PrtOptions`, `PrtNode`, `PrtNodeType`, the crisium settings, and `ResolvedPrt` with its node types, which `run({ prt: true })` reads and `RunResult.prtConfig` returns
- e707280: A `[prt.nodes.<label>]` entry can take `type = "crisium"`: `cartesi run --prt` then runs crisium, the Lua PRT player of the machine-emulator recipes, from the runtime image. As a sentinel (`mode = "sentinel"`, the default) it signs nothing and takes no account, computing the honest claims and reporting what a validator should have done. As a validator (`mode = "validator"`) it claims and disputes with a pool account, a devnet address or `private_key_file`, through a keystore the CLI makes for it, playing `kind = "honest"` (the default) or `"vandal"`, a scripted adversary that posts a made-up claim for epoch 0, loses the dispute and then idles, since only the honest player stores the checkpoints of later epochs. `warning_blocks`, `input_policy` and `dispute_policy` pass through to the player. A crisium node submits no sentry claims, so `sentry = true` is rejected on it.
- 5380d78: a crisium entry takes `anomaly_handler = "<file>.lua"`: `cartesi run --prt` mounts the file's directory into the node read-only, puts it on `LUA_PATH` after the recipes and passes `--anomaly-handler=<module>`, so the player calls the module's function with each anomaly's kind and message instead of printing it to stderr. The file's name must be a Lua module name. Since its directory is the mount, the module may `require` helpers next to it, and a subdirectory keeps the mount to that directory

### Patch Changes

- c2fbee0: fix `cartesi status --json`, which failed with `Do not know how to serialize a BigInt` when an application has a withdrawal config; its bigint fields are now written as decimal strings
- 7bd6bd9: Bump the rollups-explorer service to 2.0.0-beta.1, which supports rollups-node 2.0.0-beta.1.

## 2.0.0-alpha.43

### Minor Changes

- 3fade8e: expose the fund recovery commands as library functions: `foreclose`, `refund` and `withdraw`
- 606c6bc: add --cache-from and --cache-to options to cartesi build
  
  Expose Docker Buildx cache backend options via `--cache-from <spec>` and
  `--cache-to <spec>` CLI flags (repeatable). The same options can also be
  set per-drive in `cartesi.toml` via `cache_from` and `cache_to` arrays.
  CLI flags override the TOML values when provided.
- 7686307: expose the deposit commands as library functions: `depositEther`, `depositErc20`, `depositErc721`, `depositErc1155` and `depositErc1155Batch`
- c8889b9: expose the CLI as a library, so `build`, `run`, `hash` and the other commands can be called programmatically from a script: `import { build } from "@cartesi/cli"`

### Patch Changes

- 9396152: fix the `runNodeCommand` declaration, which a consumer compiling with `exactOptionalPropertyTypes` rejected

## 2.0.0-alpha.42

### Minor Changes

- 045ec9c: `cartesi build` and `cartesi run` now default to SDK 0.12.0-alpha.45, which carries rollups-node 2.0.0-alpha.14 with Dave 3.0.0-alpha.6 and cartesi-machine 0.22. The node's database migration was edited in place, so a database created by an earlier node can't be reused. `cartesi run` recreates its own on every start, and a node you run yourself needs a fresh one.
- 1c5af20: `cartesi run --prt` now runs a sling node for each `[prt.nodes.<label>]` entry with `type = "sling"`, as container `prt-node-<label>`, so claims the sentries agree with are accepted without waiting out `--claim-staging-period`. Pool accounts (devnet 20 to 29) are funded with 10,000 ETH by the CLI. An entry with `private_key_file` runs on your own key, whose address becomes the entry's, and you fund it. The nodes are stopped before a rebuild and started again for the redeployed application.
- 8009138: The rollups-node has its own `[prt.nodes.<label>]` entry, `type = "reference"`, implied when omitted. `claim = false` on it runs the node in reader mode, following the tournaments and recording settled epochs while sling nodes claim, as production deployments may do. Changing it takes effect on the next `cartesi run`, not on a shell rebuild.
- 8baed52: `cartesi send` and `cartesi deposit` now default to devnet account 8 instead of account 0, which the node uses to sign its claims. Pass `--from` to pick another account.
- 31d5433: `cartesi logs` and the shell's View logs now show the PRT nodes next to the rollups-node. Name services to pick some, e.g. `cartesi logs prt-node-green`.
- 454d24a: Require cartesi-machine 0.22. Machines stored by 0.21 can't be loaded by 0.22: rebuild and redeploy every application.
- 5c752fe: `cartesi run` now rejects a `CARTESI_BLOCKCHAIN_HTTP_ENDPOINT` the rollups-node can't use before starting anything. It must be an http(s) URL with a DNS name or IP address. The error doesn't show the value, which may hold credentials.
- cdfc144: `cartesi run --prt` now deploys the application with the PRT sentries set in `cartesi.toml`. A `[prt]` section names an optional `sentry_manager` and one `[prt.nodes.<label>]` table per node, with `sentry = true` on the ones to appoint. The sentries are appointed on the consensus in file order. An entry with `type = "sling"` and no `address` gets one of the CLI's PRT pool, devnet accounts 20 to 29. An entry with only an `address` is appointed and run elsewhere. Without `--prt` the section is ignored.

### Patch Changes

- 3e6b039: `cartesi run --default-block` no longer accepts `pending`, which the rollups-node no longer supports. Use `latest`, `safe` or `finalized`.
- 3a06730: Bump the rollups-explorer service to 2.0.0-alpha.6, which supports rollups-node 2.0.0-alpha.14.
- 91e6a0d: `cartesi run`'s Build and redeploy no longer fails with "CARTESI_CONTRACTS_APPLICATION_FACTORY_ADDRESS: variable not defined". The CLI now passes the devnet's ApplicationFactory address to the node, which `CARTESI_CONTRACTS_APPLICATION_FACTORY_ADDRESS` can still override.
- de862cd: `CARTESI_*_FILE` key files set on the host now reach the node container as copies the node can read. Before, only the path was forwarded and the node couldn't read the file.
- 0936380: Use the Dave 3.0.0-alpha.6 PRT contracts. Every PRT address moves, including the devnet DaveAppFactory. The rollups contract addresses are unchanged.
- 1389b97: Keep `$` in the `CARTESI_*` variables `cartesi run` forwards to the node and in its `--fork-url`. Docker Compose read `$name` in them as a variable, so a value such as a password or an API key in a URL arrived changed.

## 2.0.0-alpha.41

### Patch Changes

- 5ff9169: Bump rollups-explorer service to latest alpha.5. It adds the feature to request a refund(s) from deposits on a non-accepted epoch due to application foreclosure.
- 7d296fb: print only the message of an error, as intended, instead of a minified class name and a stack trace. The CLI is now built for production unless `NODE_ENV` says otherwise; build with `NODE_ENV=development` to get the full error.
- d72c0f9: reject unknown keys in `cartesi.toml`. A key the CLI doesn't read, such as a misspelling like `sise`, a key of another builder, or a key of a removed feature like `[withdrawal.config]`, now fails `build`, `run` and `shell` with a message naming the key, the table it is in and the keys that table accepts, e.g. `Unknown key 'sise' in [drives.root] (builder = "docker" by default), expected one of: …`. A key written after the last table header belongs to that table, so a trailing `sdk = "…"` is reported too. Drive names, nvram labels and the variables under `[machine.env]` stay free, missing keys keep their defaults, and the files merged with `-c` are checked as one, so a later file can't change the builder of a drive whose builder-specific keys an earlier file set. The commands that read the snapshot with the project `sdk`, such as `hash`, `send`, `deposit` and `withdraw`, now report an invalid `cartesi.toml` instead of falling back to the default SDK image.

## 2.0.0-alpha.40

### Patch Changes

- 2d6f72f: remove unused dependencies, replace tmp with node:fs, and stop installing bundled runtime dependencies

## 2.0.0-alpha.39

### Minor Changes

- c7270bc: derive the emergency withdrawal configuration from the accounts drive. Mark the raw drive or nvram that holds the accounts with `accounts_drive = true`, and set `accounts_drive_size` to use only the beginning of a larger drive. `accounts_drive_start_index` and `log2_max_num_of_accounts` are read from the built machine. `[withdrawal]` holds optional overrides: `guardian` and `withdrawal_output_builder`, which default to devnet values (a fork must set the builder), and `account_size` in bytes, 32 by default. `cartesi build` prints the accounts drive and the resulting configuration. `[withdrawal.config]` is no longer supported: remove it and mark the accounts drive instead. An accounts drive in an nvram deploys, but can't be withdrawn from until a rollups-node release with nvram support is in the SDK; use a raw flash drive until then.

### Patch Changes

- 4bd7313: drive `size` and `extra_size` accept the same units as nvram sizes, so "4Mi" now means 4 MiB instead of 4 bytes, and sizes up to petabytes are accepted. Sizes must be a whole number of bytes.

## 2.0.0-alpha.38

### Minor Changes

- 106a182: Add the `foreclose`, `refund` and `withdraw` commands to recover funds from a foreclosed application in the local environment. They run `cartesi-rollups-cli` and `cartesi-rollups-machine-tool` inside the rollups node container.

  - `cartesi foreclose` forecloses the application, signing as the guardian of its withdrawal config. By default it signs with the node's signer and finds the guardian among the first 20 accounts of its mnemonic, or uses `--account-index`. A guardian outside the node's signer is set for that one command with `CARTESI_AUTH_MNEMONIC` or `CARTESI_AUTH_PRIVATE_KEY` (and `CARTESI_AUTH_KIND` when both are set).
  - `cartesi refund <input-index>` refunds a deposit that was not finalized before the foreclosure. The input bytes are read from the node, or from `--input-file`.
  - `cartesi withdraw --account <address>` withdraws the finalized balance of an account. It replays the application up to its last finalized epoch, generates the accounts drive proofs, proves the accounts drive root once, and withdraws. `--proof-file` withdraws with a proof generated elsewhere, once the accounts drive root is proven.

  All three accept `--yes`, `--json`, `--no-wait` and `--wait-timeout`, which are forwarded to `cartesi-rollups-cli`.

  The replay re-runs every accepted input of the application, so it takes longer the more inputs a long-running application has processed. It stores a snapshot about the size of the machine RAM in the node container's `/tmp`, so it is bounded by the memory and disk available to the container (see `cartesi run --memory`). The snapshot is reused by further withdrawals of the same application, and is lost when the environment is recreated.

### Patch Changes

- 149f839: Bump rollups-explorer to version 2.0.0-alpha.4
- c9878d6: Fix the cartesi-machine version check ignoring its `forceDocker` option, which made it report the version of the host binary instead of the one inside the SDK image.
- 4a16187: Bump CLI default sdk to 0.12.0.alpha.44
- f48d0a3: `build` and `shell` now check the cartesi-machine version before booting and stop with an explicit message when it is unsupported, instead of surfacing the emulator's `unrecognized option` traceback.
- 242e45c: fix portal naming in address-book
- bb31cfe: Add support for `nvrams` in `cartesi.toml`. An nvram is a raw range of bytes the guest reaches through a `/dev/uio*` device, with no filesystem and no mount point, so writes are visible to the emulator without a page cache in between. Declare one with `[nvrams.<label>]` and either `size`, for a range filled with zeros, or `filename`, pointing at an existing raw image whose size defines the range. Add `shared` so guest writes are persisted to the image, and `user` so the unprivileged entrypoint user can write to it. Up to 8 nvrams are supported, their labels cannot collide with drive labels, and sizes must be a multiple of 4Ki.
- 717a859: bump dependencies
- 481cc2f: Set the minimum cartesi-machine version to 0.21.0. The `nvrams` configuration depends on its `--nvram` option, so a host install of an earlier version will no longer work.
- fdd6d93: `doctor` now reports the cartesi-machine version and fails when it does not satisfy the version required by the CLI.

## 2.0.0-alpha.37

### Patch Changes

- adabfce: Pass `--claim-staging-period` to the node for every consensus type. It was dropped when deploying with `--prt`, so a value given alongside that flag was silently ignored.
- 8e2b61b: Add `TestUsdc` to the devnet address book, and `RefundOutputBuilder` and `UsdWithdrawalOutputBuilderFactory` to the common one.
- ac36819: Read the machine snapshot hash with the project's SDK image. Without a local `cartesi-machine-stored-hash`, `cartesi run`, `cartesi hash` and the commands that look up the deployed application read the snapshot in the default SDK image, whose emulator may not load a snapshot built by the `sdk` configured in `cartesi.toml`.
- cd0053e: Fix `cartesi deposit` for ERC-20, ERC-721 and ERC-1155 against the renamed portal functions.
- 13459ca: Warn in `cartesi run` when the application stops being healthy, reporting the node's reason instead of letting it go quiet while inputs keep being accepted on-chain.
- c6b1018: Allow the node's six `CARTESI_AUTH_*` claimer variables to be overridden from the host environment, matching the PRT set. Without `CARTESI_AUTH_KIND` only plain-mnemonic signing was reachable.
- 096c71a: Colour the application status in `cartesi status`, distinguishing the recoverable `FAILED` state from the terminal ones, and print the node's reason beneath the table.
- 110ff22: Stop waiting for a service whose container has exited, so a crash loop reports immediately instead of retrying until the timeout.
- d662ae4: Recognize the four terminal application states the node reports (`GUEST_EXCEPTION`, `MACHINE_HALTED`, `MCYCLE_OVERFLOW`, `UNEXPECTED_YIELD`) and surface the node's `reason` diagnostic alongside them.
- 37271db: Bump the default SDK to `0.12.0-alpha.43`, which carries cartesi-machine 0.21 and rollups-node 2.0.0-alpha.13.
- adaf328: Bound the wait for services to become healthy. The backoff had no upper limit, so a service that never started held `cartesi run` for up to 19 hours instead of failing.
- 5376fe9: Fix fork validation against rollups-contracts 3.0.0-alpha.10 and dave 3.0.0-alpha.5.
- 4fa55ad: Pass the devnet mnemonic to the node as `CARTESI_PRT_AUTH_MNEMONIC`. The node starts its PRT service on every run and, with claim submission enabled by default, that service requires its own signer, for which PRT has no default.
- caff871: Generate contracts from the rollups-contracts and dave releases instead of `@cartesi/devnet`.
- 25a4e65: Allow the node's six `CARTESI_PRT_AUTH_*` variables to be overridden from the host environment.

## 2.0.0-alpha.36

### Minor Changes

- 5625142: feat: support `env` and `env_file` in the `[machine]` section of `cartesi.toml`

  Environment variables can now be injected into the Cartesi Machine build
  without relying solely on the Dockerfile `ENV`. Define an `env` table with
  inline key/value pairs and/or point `env_file` at a `.env` file. Precedence,
  from lowest to highest, is: Docker image `ENV` (when `use_docker_env` is
  enabled), `env_file`, then the `env` table.

- 3415ff8: allow `address-book` to print a single contract's address when given its name (useful for shell scripting instead of `--json` + `jq`)

### Patch Changes

- 69d59d7: Print logs of the build process when passing --verbose to the build command. It also uses the buildx-metadata generated to recover the image-id not relying on the stdout regardless of the value passed to the --progress flag.

## 2.0.0-alpha.35

### Patch Changes

- 737a714: Add support to read and check a withdrawal config through a toml file.
- ffcb643: Update docker flag by adding tty when using the shell command. It fixes "unable to open a TTY" error returned by cartesi-machine.
- 2e47bbb: Bump cartesi/sdk image to version 0.12.0-alpha.41.
- b227cce: Improve validation when cli is used with fork-url by checking in the network if it is deployed and also based on ABI if a method can be called.
- 6953f22: Remove CARTESI_BLOCKCHAIN_WS_ENDPOINT environment variable from the node docker compose file construction. It is not supported by rollups-node alpha.12
- 6c96461: Bump @cartesi/devnet package to alpha.14 and remove @cartesi/rollups package.
- e79deeb: Refactor how to retrieve the machine-hash from the image built. the hash file is not generated in the new emulator 0.20.0.
- c279a3f: Add new TestUsdWithdrawalOutputBuilder to be listed in the address-book. Also, refactor deposits ERC-20 and ERC-721 to use new Fungible and non-fungible test token addresses.
- dac1497: Add CORS declaration to the node proxy rules when building the docker compose file.
- ba80b25: Add support to modify rollups-node environment variables by setting your own CARTESI\_\* environment variables in the host machine e.g. CARTESI_AUTH_MNEMONIC and CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX. This facilitates configuration when testing foreclosure/emergency-withdraws.
- a8aaa70: Add new --list-supported-variables to RUN command to return a JSON object by service listing all supported variables to that specific service e.g. rollups-node
- dceddbb: Bump rollups-explorer to version 2.0.0-alpha.3
- 4abf611: Refactor Status command to use status instead of state and also display the new enabled property. Status and enabled are separated in intent.
- debec35: Add support to withdrawal-config and way to setup claim-staging-period (Authority/Quorum only) when using the RUN command.
- 7ea8047: Remove --no-rollup flag pass down to the cartesi-machine as this flag does not exist on 0.19 and 0.20 versions.
- e354263: Update flashdrive label option from filename to data_filename. Also bump required-version for cartesi-machine tests to 0.20.0

## 2.0.0-alpha.34

### Patch Changes

- 7b7377c: Bump cartesi SDK to version 0.12.0-alpha.39. It includes the new rollups-node 2.0.0-alpha.11
- 2ff3889: Update explorer compose definitions to integrate with new rollups-explorer service.

## 2.0.0-alpha.33

### Patch Changes

- b612d55: Bump CLI default SDK version from alpha.37 to alpha.38.

## 2.0.0-alpha.32

### Patch Changes

- 207c7b4: Replace --force flag to the new --yes to skip confirmation prompts on apps remove action.
- e1ea313: Bump devnet@2.0.0-alpha.11 and cartesi/rollup@2.2.0 npm packages.
- d0cbdbe: Bump CLI default SDK version from alpha.34 to alpha.37.

## 2.0.0-alpha.31

### Patch Changes

- 9444f31: make Authority the default consensus mode

## 2.0.0-alpha.30

### Patch Changes

- 848cd68: enable docker-init for rollups_node service

## 2.0.0-alpha.29

### Patch Changes

- 37f7452: add anvil fork mode to `cartesi run`
- 4d364b7: changes to run to work better with detached stdin (no shell)

## 2.0.0-alpha.28

### Patch Changes

- 4d8a561: faster polling interval for cartesi send

## 2.0.0-alpha.27

### Patch Changes

- 9c7454c: bump minimum Docker and Docker Compose versions
- 0cab5f4: migrate from vitest to bun:test
- a8b705c: option to send abi packed encoded inputs
- 48abd21: fix command create --template=cpp was conflicting with cpp-low-level

## 2.0.0-alpha.26

### Patch Changes

- 7d602a5: fix package.json loading for version

## 2.0.0-alpha.25

### Patch Changes

- 300a98b: migrate format from prettier to biome
- 5b127df: switching back chainId from 13370 to 31337

## 2.0.0-alpha.24

### Patch Changes

- fcc8e38: fix node build

## 2.0.0-alpha.23

### Patch Changes

- 0cff1cd: bump sdk

## 2.0.0-alpha.22

### Patch Changes

- e80638c: migrate compose from YAML to TS
- d2d7f9a: bump devnet to 2.0.0-alpha.8
- 8f82c4e: optional authority deployment
- c54d179: bump explorer
- 8a6bf9e: PRT application deployment
- 7812a8d: migrate to bun
- fdd9154: bump to cartesi/sdk:0.12.0-alpha.27
- 5490a39: fetch application template without giget dependency

## 2.0.0-alpha.21

### Minor Changes

- 929b8ea: remove graphql support

### Patch Changes

- 5589d4f: bump to cartesi/sdk:0.12.0-alpha.25

## 2.0.0-alpha.20

### Patch Changes

- cb12f9d: +bump to cartesi/sdk:0.12.0-alpha.24
- 7285c04: make sqhashfs drive deterministic

## 2.0.0-alpha.19

### Patch Changes

- 05f5228: bump to cartesi/sdk:0.12.0-alpha.23

## 2.0.0-alpha.18

### Minor Changes

- a540baf: Added support for single and batch erc1155 deposit to applications via the cli

### Patch Changes

- 070bc63: quote ENV vars during build when it contains spaces
- 0cd7431: adapt to rollups-node:2.0.0-alpha.7
- cc15f37: fix run logs interruption

## 2.0.0-alpha.17

### Patch Changes

- 0698614: Bump rollups-explorer to version 1.3.3

## 2.0.0-alpha.16

### Patch Changes

- e8dddfa: possibility to use an override config file
- fa72afb: remove unnecessary interactive config
- a339107: additional config flags to drive machine build
- 0658f9b: fix case of no cartesi.toml
- 957b4f1: support buildArgs in docker builder
- 5d081d8: remove unused image argument from shell command
- b56724a: replace crane with buildx build ouput type=tar
- f72a816: Bump rollups-explorer to 1.2.0
- fa72afb: remove unnecessary store config
- ea01e6e: change from —append-entrypoint to command
- ea2532c: fix: download image only when it doesn't exists locally
- beef75c: add hidden debug flag to not remove intermediate build files
- 41786c8: change all toml keys to use snake_case
- 8975979: remove unnecessary finalHash config
- 80bea97: fix ram_image default value
- 2578e22: add missing "until" usage at logs command
- e3df410: fix: read entrypoint from cartesi.toml
- eb5ce3a: fix amount display in erc20 deposit

## 2.0.0-alpha.15

### Patch Changes

- d7c7638: bump rollups-explorer to 1.0.0

## 2.0.0-alpha.14

### Minor Changes

- 16e1c20: Added support for new Cartesi Java template

### Patch Changes

- 8d1db59: fix address resolution in send command
- 9a21da4: replaced `cartesi send erc20` by `cartesi deposit erc20`
- 9a21da4: replaced `cartesi send generic` by `cartesi send`
- 8d1db59: remove start and stop commands
- 9a21da4: replaced `cartesi send erc721` by `cartesi deposit erc721`
- bc77352: reduce default block time to 2s
- 9a21da4: replaced `cartesi send ether` by `cartesi deposit ether`
- 6b7a04d: refactored run command, with rebuild option
- d2330c2: follow log on run logs option
- e48f347: set minimum cartesi-machine version to 0.19.0
- bc0bcb3: use first free port starting from 6751

## 2.0.0-alpha.13

### Patch Changes

- 6740fbe: bump @cartesi/devnet to 2.0.0-alpha.7
- 9b41979: bump explorer
- 98cfd0b: change default port from 8080 to 6751
- f7a4a63: bump cartesi/sdk to v0.12.0-alpha.19

## 2.0.0-alpha.12

### Minor Changes

- f2697a5: add option to deploy an espresso application

### Patch Changes

- f32a8a5: bump alto
- 6121e73: bump rollups-contracts to 2.0.0
- d7b7635: fix start port parsing
- 8054c99: unhide deploy command
- a947d74: remove need of rollups subcommand
- 97dcad5: adapt espresso service to updated espresso-dev-node
- f15a404: add optional passkey service

## 2.0.0-alpha.11

### Patch Changes

- a87d0a1: rollback devnet to alpha.5

## 2.0.0-alpha.10

### Minor Changes

- 2074af1: bump explorer-api to v1.0.0-alpha.3
- 2074af1: bump explorer to v1.0.0-alpha.2

## 2.0.0-alpha.9

### Major Changes

- 7af451f: DEPRECATED: cartesi create
- 7af451f: new: cartesi rollups create

### Patch Changes

- c0d7108: bump cartesi/sdk to v0.12.0-alpha.15

## 2.0.0-alpha.8

### Major Changes

- 82728ca: move anvil service from http://127.0.0.1:8545 to http://127.0.0.1:8080/anvil
- 9ee46f1: use devnet 2.0.0-alpha.5

### Patch Changes

- b57698a: bump machine-emulator to 0.19.0-alpha3
- b57698a: bump rollups-graphql to v2.3.11-node-20250128
- b57698a: bump rollups-contracts version to v2.0.0-rc.17
- b57698a: bump rollups-node version to v2.0.0-alpha.2
- b57698a: change anvil chainId from 31337 to 13370
- 40fca20: use prerelease/sdk-12 branch for create command
- b57698a: bump PostgreSQL to v17

## 2.0.0-alpha.7

### Major Changes

- 1fede95: change espresso endpoint to /transaction
- c1f8ba8: fix name of bundler service
- c4b139d: improve startup time

## 2.0.0-alpha.6

### Major Changes

- 0b7f523: DEPRECATED: cartesi deploy build
- 5f28484: add rollups logs command
- 1a50596: new: cartesi rollups deploy
- 93d5f04: improve startup time using start-interval
- 1a50596: DEPRECATED: cartesi run
- 6a68e5f: change verbose behavior
- 1a50596: new: cartesi rollups stop
- c4205e1: improve startup feedback
- bbb281d: pulling images before starting
- 1a50596: new: cartesi rollups start
- 1a50596: new: cartesi rollups status
- d8a569e: change default block to 'latest'
- 6f259f3: use cartesi/sdk:0.12.0-alpha.11
- 0b7f523: DEPRECATED: cartesi deploy

### Minor Changes

- 8ab5648: improve doctor command

### Patch Changes

- 19ff387: add rollups-espresso-reader service

## 2.0.0-alpha.5

### Patch Changes

- 18d2b36: migrate away from oclif to commander

## 2.0.0-alpha.4

### Minor Changes

- e79c0bb: add `--enable-espresso` to `cartesi run`
- 1147180: disable evm input reader when --enable-espresso is used

### Patch Changes

- 96fcccb: bump postgresql to 16

## 2.0.0-alpha.3

### Major Changes

- fd9e215: remove container after execution
- 21375e8: set default ram-image to always be '/usr/share/cartesi-machine/images/linux.bin'

## 2.0.0-alpha.2

### Patch Changes

- f922b64: bump sdk

## 2.0.0-alpha.1

### Patch Changes

- 29ba930: enforce build for linux/riscv64 platform

## 2.0.0-alpha.0

### Major Changes

- 63ddeb9: bump sdk to 0.12
- 93a5513: remove command `send dapp-address`
- ca4e0a9: build based on cartesi.toml

## 1.5.0

### Minor Changes

- 3e2ae36: v1.5

## 1.4.0

### Minor Changes

- 5154fb8: v1.4

## 1.3.0

### Minor Changes

- 4d2f8bc: v1.3

## 1.2.0

### Minor Changes

- 93744f4: v1.2

## 1.1.0

### Minor Changes

- 3353d3c: v1.1

### Patch Changes

- 3353d3c: fix release process

## 1.0.0

### Major Changes

- 6bd3be3: 1.0 release

## 0.16.1

### Patch Changes

- 6e6a17d: adds --dry-run to run command
- f478043: bump cartesi/rollups-node to 1.5.1
- 44c5cca: add --cpus and --memory to run command

## 0.16.0

### Minor Changes

- 988b0b8: flags to disable optional services (explorer, bundler, paymaster)

```diff
$ cartesi run --help
(...)
FLAG DESCRIPTIONS
+  --disable-bundler  disable bundler service
+
+    disable local bundler service to save machine resources
+
+  --disable-explorer  disable explorer service
+
+    disable local explorer service to save machine resources
+
+  --disable-paymaster  disable paymaster service
+
+    disable local paymaster service to save machine resources
```

- 94e15ee: account abstraction contracts information

```diff
$ cartesi address-book
Contract                     Address
AuthorityHistoryPairFactory  0x3890A047Cf9Af60731E80B2105362BbDCD70142D
CartesiDAppFactory           0x7122cd1221C20892234186facfE8615e6743Ab02
DAppAddressRelay             0xF5DE34d6BbC0446E2a45719E718efEbaaE179daE
+EntryPointV06                0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789
+EntryPointV07                0x0000000071727De22E5E9d8BAf0edAc6f37da032
ERC1155BatchPortal           0xedB53860A6B52bbb7561Ad596416ee9965B055Aa
ERC1155SinglePortal          0x7CFB0193Ca87eB6e48056885E026552c3A941FC4
ERC20Portal                  0x9C21AEb2093C32DDbC53eEF24B873BDCd1aDa1DB
ERC721Portal                 0x237F8DD094C0e47f4236f12b4Fa01d6Dae89fb87
EtherPortal                  0xFfdbe43d4c855BF7e0f105c400A50857f53AB044
InputBox                     0x59b22D57D4f067708AB0c00552767405926dc768
+LightAccountFactory          0x00004EC70002a32400f8ae005A26081065620D20
SelfHostedApplicationFactory 0x9E32e06Fd23675b2DF8eA8e6b0A25c3DF6a60AbC
+SimpleAccountFactory         0x9406Cc6185a346906296840746125a0E44976454
+SmartAccountFactory          0x000000a56Aaca3e9a4C479ea6b6CD0DbcB6634F5
+KernelFactoryV2              0x5de4839a76cf55d0c90e2061ef4386d962E15ae3
+KernelFactoryV3              0x6723b44Abeec4E71eBE3232BD5B455805baDD22f
+KernelFactoryV3_1            0xaac5D4240AF87249B3f71BC8E4A2cae074A3E419
TestToken                    0x92C6bcA388E99d6B304f1Af3c3Cd749Ff0b591e2
TestNFT                      0xc6582A9b48F211Fa8c2B5b16CB615eC39bcA653B
TestMultiToken               0x04d724738873CB6a86328D2EbAEb2079D715e61e
+VerifyingPaymasterV06        0x28ec0633192d0cBd9E1156CE05D5FdACAcB93947
+VerifyingPaymasterV07        0xc5c97885C67F7361aBAfD2B95067a5bBdA603608
CartesiDApp                  0xab7528bb862fb57e8a2bcd567a2e929a0be56a5e
```

- 1e6de57: account abstraction services (bundler and paymaster)

```diff
$ cartesi run
prompt-1     | Anvil running at http://localhost:8545
prompt-1     | GraphQL running at http://localhost:8080/graphql
prompt-1     | Inspect running at http://localhost:8080/inspect/
prompt-1     | Explorer running at http://localhost:8080/explorer/
+prompt-1     | Bundler running at http://localhost:8080/bundler/rpc
+prompt-1     | Paymaster running at http://localhost:8080/paymaster/
prompt-1     | Press Ctrl+C to stop the node
```

### Patch Changes

- 1031dd0: remove workaround of anvil bug
- e37a8fd: enable json output of cartesi deploy build

## 0.15.1

### Patch Changes

- d796cd2: Update SDK version for project scaffold from 0.6 to 0.9

## 0.15.0

### Minor Changes

- 5274d0c: bump node to 1.5.0, change epoch duration semantics and option name
- 8b52ba8: bump sdk to 0.9.0 (new anvil version)

## 0.14.3

### Patch Changes

- f934a42: fix: actually use sdk_name

## 0.14.2

### Patch Changes

- 65fb9fd: feat: allow to select sdk with .sdk_name label

## 0.14.1

### Patch Changes

- f1c83d9: update explorer (fix processing bug)

## 0.14.0

### Minor Changes

- aa088e9: bump to cartesi/sdk:0.6.0 in build and shell
- 9e21c32: use cartesi/sdk for devnet
- 9b527cc: bump default sdk in create to 0.6

### Patch Changes

- 5cf5187: fixed checking docker and docker compose in doctor command
- e1acf89: use crane to build rootfs tarball

## 0.13.1

### Patch Changes

- aea5435: fix ext2 drive size specification

## 0.13.0

### Minor Changes

- 459ab03: use latest devnet (renamed test tokens)
- 31f0894: add base_sepolia

### Patch Changes

- fbb1747: support to base network
- c629806: remove unused Marketplace contract from address-book
- 18b5b37: refactor sunodo build

## 0.12.0

### Minor Changes

- fb2b1df: move to sdk 0.4 (machine-emulator-sdk 0.17.1)
- 695189c: remove metamask mobile wallet support
- d6d969e: replace arbitrum-goerli and optimism-goerli with arbitrum-sepolia and optimism-sepolia
- 5d077e6: remove walletconnect mobile wallet support

### Patch Changes

- de39bd5: remove unused ledgerhq package
- 012bf1d: fix checking of flag --run-as-root for sunodo shell command

## 0.11.2

### Patch Changes

- 87aaf79: fix no-backend mode

## 0.11.1

### Patch Changes

- 22c2ac7: fix default template branch

## 0.11.0

### Minor Changes

- 4f378cb: use cartesi/rollups-node:0.7.0 instead of our own sunodo/rollups-node
- 5275f61: add deploy command for self-hosted deployment
- faf2df8: upgrade rollups-explorer to current version
- 93aa5e5: add sunodo hash command
- 394cc65: change default epoch duration from 1 day to 1 hour
- 1fa988a: bump devnet version
- 1ee42f0: add private key option to wallet connection

### Patch Changes

- 9d4cb5e: make sunodo send erc20 ask for the amount
- 3f5c963: make application builds reproducible
- 2552670: reduce sunodo run verbosity

## 0.10.4

### Patch Changes

- e4e6837: fix .sunodo/ files permissions (#352)
- 2176d01: prepare to enable external database
- fcfa06a: extract prompt service to its own compose file
- 74d62da: invert service dependency on compose files
- fe7e52f: add --listen-port to run command
- 121efc2: fix --json command flag

## 0.10.3

### Patch Changes

- d67a529: refactor docker compose files

## 0.10.2

### Patch Changes

- f52ec03: bump to sunodo/rollups-node:0.6.1

## 0.10.1

### Patch Changes

- 887649c: fix sunodo/rollups-node version

## 0.10.0

### Minor Changes

- 90a783b: adapt to sunodo/rollups-node:0.6.0

### Patch Changes

- cb3c899: fix .sunodo/ permission during build

## 0.9.5

### Patch Changes

- 320df7b: sync advance-runner and s6-rc timeouts

## 0.9.4

### Patch Changes

- ff2d7ce: Remove the prompt Docker volume and use environment variables instead.
- 8c7d10e: use env_file: over environment: at compose
- 36c43c7: fix epoch closing
- 8237cc3: Add traefik config generator compose file to use shared volume in traefik.

## 0.9.3

### Patch Changes

- b2bce2d: update anvil version

## 0.9.2

### Patch Changes

- 5bda3e6: revert viem back to 1.15.4 (https://github.com/wagmi-dev/viem/issues/1323)

## 0.9.1

### Patch Changes

- 71e7c44: add docker compose snapshot volumes for different sunodo run options

## 0.9.0

### Minor Changes

- 149d2ba: bump sunodo/rollups-node to 0.5.0, which uses cartesi/rollups-node 1.1.0
- c5cf99e: add rollups-explorer to sunodo local runtime environment

## 0.8.4

### Patch Changes

- 7a39ead: sunodo run will accept a .sunodo.env file

## 0.8.3

### Patch Changes

- 8710678: fix send --chain-id for local devnet
- 5b616e7: fix regression on address-book outside a dapp directory

## 0.8.2

### Patch Changes

- 9515326: bump minimum docker compose version to 2.21.0 (docker breaking change)

## 0.8.1

### Patch Changes

- 9d82fd7: bump rollups to 1.0.2

## 0.8.0

### Minor Changes

- 384b808: add no-backend flag to sunodo run command

### Patch Changes

- 26169e2: fix error message of graceful shutdown of sunodo run
- 57896a0: bump rollups to 1.0.1
- 426a213: fix address-book so getting dapp address works with no-backend

## 0.7.1

### Patch Changes

- ab2066c: add typescript template
- 9551a97: fix brew installation
- 658f9d1: add rust template
- b0219f8: change default sunodo/sunodo-templates repository default branch the create command uses
- 6a26d4c: bump devnet to 1.1.0

## 0.7.0

### Minor Changes

- 6f76cf8: hide host's machine-snapshot from validator container
- 3502bba: bump machine-emulator-sdk to 0.16.2
- 28e7bdc: replacing `network` command option with `chain-id`, which is always an integer
- 120239b: remove the --network option of sunodo build
- 611c1ba: bump rollups to 1.0.0

### Patch Changes

- 918601a: fix check of send generic hex value

## 0.6.0

### Minor Changes

- 553fa5d: new command `sunodo send` and its sub-commands to send inputs
- 97a35e0: new command `sunodo doctor` to check system requirements
- 553fa5d: new command `sunodo address-book` to know the addresses of deployed contracts
- cbddb6f: new `sunodo create` templates for `go` and `ruby`
- fd955e3: adjust non-verbose mode of `sunodo run` to always print output of the application
- e175be4: bump rollups to 0.9.1

## 0.5.0

### Minor Changes

- 240b9ac: add new templates (cpp, cpp-low-level, lua)

### Patch Changes

- 8faed78: fix issue #68 using retar tool of new SDK
- 0908b7c: bump to sunodo/rollups-node:0.1.1
- ad9d396: change default SDK version to 0.15.0

## 0.4.0

### Minor Changes

- cd8a3f4: - new `sunodo run` command

## 0.3.1

### Minor Changes

- Fix [#34](https://github.com/sunodo/sunodo/issues/34)

## 0.3.0

### Minor Changes

- First version using new web3 architecture
- Initial version of `sunodo build`
- Initial version of `sunodo clean`
- Initial version of `sunodo shell`

## 0.2.0

### Minor Changes

- First working version of CLI with deployed API
  ansactions

## 0.1.0

### Minor Changes

- First prototype
