import { describe, expect, it } from "bun:test";
import * as fs from "node:fs";
import * as path from "node:path";
import {
    defaultConfig,
    defaultMachineConfig,
    DuplicateLabelError,
    getAccountsDrive,
    InvalidAccountsDriveError,
    InvalidAddressValueError,
    InvalidBooleanValueError,
    InvalidBuilderError,
    InvalidBytesValueError,
    InvalidDriveFormatError,
    InvalidEmptyDriveFormatError,
    InvalidEnvError,
    InvalidNumberValueError,
    InvalidNvramSizeError,
    InvalidPrtConfigError,
    InvalidStringValueError,
    InvalidTableError,
    InvalidWithdrawalConfigError,
    MissingNvramSourceError,
    MultipleAccountsDrivesError,
    parse,
    RequiredFieldError,
    TooManyNvramsError,
    UnknownConfigKeyError,
} from "../../src/config.js";

const fixturesDir = path.join(__dirname, "config", "fixtures");
const fixtures = fs
    .readdirSync(fixturesDir, { recursive: true, encoding: "utf-8" })
    .filter((name) => name.endsWith(".toml"))
    .sort();
const loadFixture = (name: string) => [
    fs.readFileSync(path.join(fixturesDir, name), "utf-8"),
];

describe("when parsing the fixtures", () => {
    // every fixture is a valid config, so no key they use is unknown to the parser
    it.each(fixtures)("should parse %s", (name) => {
        expect(() => parse(loadFixture(name))).not.toThrow();
    });

    // full.toml gives every key a value other than its default at least once, so a key the parser
    // reads but doesn't list fails here, and so does one it stops reading. The strict match also
    // fails on a new field the expected object doesn't list, even an unset one.
    it("should parse every key of full.toml", () => {
        expect(parse(loadFixture("full.toml"))).toStrictEqual({
            sdk: "my-sdk:dev",
            // the deprecated format has no [run] section, so it always defaults
            run: {},
            machine: {
                assertRollingTemplate: true,
                bootargs: ["no4lvl", "quiet"],
                entrypoint: "/usr/local/bin/app",
                env: { FOO: "bar" },
                envFile: ".env",
                maxMCycle: 0n,
                ramImage: "/usr/share/cartesi-machine/images/linux.bin",
                ramLength: "256Mi",
                useDockerEnv: false,
                useDockerWorkdir: false,
                user: "dapp",
            },
            drives: {
                root: {
                    builder: "docker",
                    buildArgs: ["RELEASE=1"],
                    cacheFrom: ["type=gha"],
                    cacheTo: ["type=gha,mode=max"],
                    context: "backend",
                    dockerfile: "backend/Dockerfile",
                    extraSize: 100 * 1024 * 1024,
                    format: "sqfs",
                    image: undefined,
                    mount: undefined,
                    shared: false,
                    tags: ["app:latest"],
                    target: "runtime",
                    user: "dapp",
                },
                tools: {
                    builder: "docker",
                    buildArgs: [],
                    cacheFrom: [],
                    cacheTo: [],
                    context: ".",
                    dockerfile: "Dockerfile",
                    extraSize: 0,
                    format: "ext2",
                    image: "cartesi/tools:0.1.0",
                    mount: "/opt/tools",
                    shared: undefined,
                    tags: [],
                    target: undefined,
                    user: undefined,
                },
                data: {
                    builder: "directory",
                    directory: "./data",
                    extraSize: 10 * 1024 * 1024,
                    format: "sqfs",
                    mount: "/usr/share/app",
                    shared: undefined,
                    user: undefined,
                },
                scratch: {
                    builder: "empty",
                    format: "ext2",
                    mount: "/tmp/scratch",
                    shared: undefined,
                    size: 8 * 1024 * 1024,
                    user: undefined,
                },
                doom: {
                    builder: "none",
                    filename: "./games/doom.sqfs",
                    format: "sqfs",
                    mount: "/usr/local/games/doom",
                    shared: undefined,
                    user: undefined,
                },
                files: {
                    builder: "tar",
                    extraSize: 1024 * 1024,
                    filename: "build/files.tar",
                    format: "sqfs",
                    mount: undefined,
                    shared: undefined,
                    user: undefined,
                },
                accounts: {
                    builder: "empty",
                    format: "raw",
                    mount: false,
                    shared: undefined,
                    size: 8 * 1024 * 1024,
                    user: undefined,
                    accountsDrive: true,
                    accountsDriveSize: 4 * 1024 * 1024,
                },
            },
            nvrams: {
                input: {
                    filename: undefined,
                    size: 4096,
                    shared: undefined,
                    user: undefined,
                },
                output: {
                    filename: undefined,
                    size: 4096,
                    shared: true,
                    user: "dapp",
                },
                seed: {
                    filename: "./seed.raw",
                    size: undefined,
                    shared: undefined,
                    user: undefined,
                },
            },
            prt: {
                sentryManager: "0x3333333333333333333333333333333333333333",
                nodes: {
                    reference: {
                        type: "reference",
                        sentry: false,
                        claim: false,
                    },
                    blue: { type: "sling", sentry: false },
                    first: { type: "sling", sentry: true },
                    mine: {
                        type: "sling",
                        sentry: true,
                        address: "0x4444444444444444444444444444444444444444",
                    },
                    theirs: {
                        sentry: true,
                        address: "0x5555555555555555555555555555555555555555",
                    },
                    watch: {
                        type: "crisium",
                        sentry: false,
                        mode: "sentinel",
                        warningBlocks: 5,
                        anomalyHandler: "prt/alerts.lua",
                    },
                    red: {
                        type: "crisium",
                        sentry: false,
                        mode: "validator",
                        kind: "vandal",
                        inputPolicy: "safe",
                        disputePolicy: 2,
                    },
                },
            },
            withdrawal: {
                guardian: "0x1111111111111111111111111111111111111111",
                withdrawal_output_builder:
                    "0x2222222222222222222222222222222222222222",
                account_size: 64,
            },
        });
    });
});

describe("when parsing a cartesi.toml config", () => {
    it("should load the default config when file is empty", () => {
        const config = parse([""]);
        expect(config).toEqual(defaultConfig());
    });

    it("non-standard root drive", () => {
        const config = parse([
            `[drives.root]
builder = "docker"
dockerfile = "backend/Dockerfile"
shared = true`,
        ]);

        expect(config).toEqual({
            ...defaultConfig(),
            drives: {
                root: {
                    buildArgs: [],
                    builder: "docker",
                    cacheFrom: [],
                    cacheTo: [],
                    dockerfile: "backend/Dockerfile",
                    context: ".",
                    extraSize: 0,
                    format: "ext2",
                    image: undefined,
                    mount: undefined,
                    tags: [],
                    target: undefined,
                    shared: true,
                    user: undefined,
                },
            },
        });
    });

    it("should parse cache_from and cache_to for docker drive", () => {
        const config = parse([
            `[drives.root]
builder = "docker"
cache_from = ["type=gha"]
cache_to = ["type=gha,mode=max"]`,
        ]);
        expect(config.drives.root).toMatchObject({
            cacheFrom: ["type=gha"],
            cacheTo: ["type=gha,mode=max"],
        });
    });

    /**
     * [machine]
     */
    describe("when parsing [machine]", () => {
        const config = `
                [machine]
                use_docker_env = true
            `;
        it("machine-config", () => {
            expect(parse([config])).toEqual({
                ...defaultConfig(),
                machine: {
                    ...defaultMachineConfig(),
                    useDockerEnv: true,
                },
            });
        });
        it("should fail for invalid bootargs", () => {
            const invalidConfig = `
                ${config}
                boot_args = ["no4lvl", "quiet", false]
            `;
            expect(() => parse([invalidConfig])).toThrowError(
                new InvalidStringValueError(false),
            );
        });
        it("should parse entrypoint", () => {
            const entrypointConfig = `
                ${config}
                entrypoint = "echo 'Hello, World!'"
            `;
            expect(parse([entrypointConfig])).toEqual({
                ...defaultConfig(),
                machine: {
                    ...defaultMachineConfig(),
                    useDockerEnv: true,
                    entrypoint: "echo 'Hello, World!'",
                },
            });
        });

        it("should parse env_file", () => {
            const envFileConfig = `
                [machine]
                env_file = ".env"
            `;
            expect(parse([envFileConfig])).toEqual({
                ...defaultConfig(),
                machine: {
                    ...defaultMachineConfig(),
                    envFile: ".env",
                },
            });
        });

        it("should fail for invalid env_file", () => {
            expect(() => parse(["[machine]\nenv_file = 42"])).toThrowError(
                new InvalidStringValueError(42),
            );
        });

        it("should parse an env table", () => {
            const envConfig = `
                [machine.env]
                FOO = "bar"
                LOG_LEVEL = "debug"
            `;
            expect(parse([envConfig])).toEqual({
                ...defaultConfig(),
                machine: {
                    ...defaultMachineConfig(),
                    env: { FOO: "bar", LOG_LEVEL: "debug" },
                },
            });
        });

        it("should parse an inline env table", () => {
            const envConfig = `
                [machine]
                env = { FOO = "bar" }
            `;
            expect(parse([envConfig])).toEqual({
                ...defaultConfig(),
                machine: {
                    ...defaultMachineConfig(),
                    env: { FOO: "bar" },
                },
            });
        });

        it("should coerce non-string scalar env values to string", () => {
            const envConfig = `
                [machine.env]
                PORT = 8080
                ENABLED = true
            `;
            expect(parse([envConfig])).toEqual({
                ...defaultConfig(),
                machine: {
                    ...defaultMachineConfig(),
                    env: { PORT: "8080", ENABLED: "true" },
                },
            });
        });

        it("should fail for a machine that is not a table", () => {
            expect(() => parse(["machine = [1]"])).toThrowError(
                new InvalidTableError("[machine]", [1]),
            );
        });

        it("should fail for an env that is not a table", () => {
            expect(() => parse(["[machine]\nenv = 42"])).toThrowError(
                new InvalidEnvError(42),
            );
        });

        it("should fail for an env value that is an array", () => {
            const envConfig = `
                [machine.env]
                FOO = ["bar"]
            `;
            expect(() => parse([envConfig])).toThrowError(
                new InvalidStringValueError(["bar"]),
            );
        });
    });

    /**
     * [withdrawal]
     */
    describe("when parsing [withdrawal]", () => {
        const accountsDrive = `
            [drives.accounts]
            builder = "empty"
            format = "raw"
            size = "4MB"
            accounts_drive = true
        `;
        const withdrawal = (config: string) =>
            parse([accountsDrive, config]).withdrawal;

        it("should parse the overrides", () => {
            const config = `
                [withdrawal]
                guardian = "0x1111111111111111111111111111111111111111"
                withdrawal_output_builder = "0x2222222222222222222222222222222222222222"
                account_size = 64
            `;
            expect(withdrawal(config)).toEqual({
                guardian: "0x1111111111111111111111111111111111111111",
                withdrawal_output_builder:
                    "0x2222222222222222222222222222222222222222",
                account_size: 64,
            });
        });

        it("should accept an empty section", () => {
            expect(withdrawal("[withdrawal]")).toEqual({});
        });

        it("should return undefined when [withdrawal] is not defined", () => {
            expect(parse([""])).toEqual({
                ...defaultConfig(),
                withdrawal: undefined,
            });
        });

        it("should fail when the section is not a table", () => {
            expect(() => withdrawal("withdrawal = 42")).toThrowError(
                new InvalidTableError("[withdrawal]", 42),
            );
        });

        it.each([
            ["64", 64],
            ['"64"', 64],
            ['"1Ki"', 1024],
        ])("should parse account_size %s as %i bytes", (value, expected) => {
            expect(withdrawal(`[withdrawal]\naccount_size = ${value}`)).toEqual(
                { account_size: expected },
            );
        });

        it.each([
            ["48", 48],
            ["16", 16],
            ['"1.5Ki"', "1.5Ki"],
            // a power of two in its low 32 bits only
            ['"6Gi"', "6Gi"],
        ])("should fail for an account_size of %s", (value, parsed) => {
            expect(() =>
                withdrawal(`[withdrawal]\naccount_size = ${value}`),
            ).toThrowError(
                new InvalidWithdrawalConfigError(
                    `account_size ${parsed} must be a power of two of at least 32 bytes, such as 32 or 64`,
                ),
            );
        });

        it.each([
            ["guardian", '"invalid_address"', InvalidAddressValueError],
            [
                "withdrawal_output_builder",
                '"invalid_address"',
                InvalidAddressValueError,
            ],
        ])(
            "should fail when %s is not a valid address",
            (key, value, error) => {
                expect(() =>
                    withdrawal(`[withdrawal]\n${key} = ${value}`),
                ).toThrowError(new error("invalid_address", key));
            },
        );
    });

    /**
     * [prt]
     */
    describe("when parsing [prt]", () => {
        const prt = (config: string) => parse([config]).prt;
        const address = (digit: string) =>
            `0x${digit.repeat(40)}` as `0x${string}`;

        it("should parse the entries in file order, with only the keys set", () => {
            const config = `
                [prt]
                sentry_manager = "${address("3")}"

                [prt.nodes.reference]
                type = "reference"
                claim = false

                [prt.nodes.blue]
                type = "sling"

                [prt.nodes.mine]
                type = "sling"
                sentry = true
                address = "${address("4")}"
                private_key_file = "secrets/sentry.key"

                [prt.nodes.theirs]
                sentry = true
                address = "${address("5")}"
            `;
            const parsed = prt(config);
            expect(parsed).toStrictEqual({
                sentryManager: address("3"),
                nodes: {
                    reference: {
                        type: "reference",
                        sentry: false,
                        claim: false,
                    },
                    blue: { type: "sling", sentry: false },
                    mine: {
                        type: "sling",
                        sentry: true,
                        address: address("4"),
                        privateKeyFile: "secrets/sentry.key",
                    },
                    theirs: { sentry: true, address: address("5") },
                },
            });
            expect(Object.keys(parsed?.nodes ?? {})).toEqual([
                "reference",
                "blue",
                "mine",
                "theirs",
            ]);
        });

        // a validator by default, and the rollups-node claims by default
        it("should default sentry to false and the reference node's claim to true", () => {
            expect(prt('[prt.nodes.blue]\ntype = "sling"')).toStrictEqual({
                nodes: { blue: { type: "sling", sentry: false } },
            });
            expect(prt('[prt.nodes.node]\ntype = "reference"')).toStrictEqual({
                nodes: {
                    node: { type: "reference", sentry: false, claim: true },
                },
            });
        });

        it.each(["sentry", "claim"])(
            "should fail when %s is not a boolean",
            (key) => {
                const type = key === "claim" ? "reference" : "sling";
                expect(() =>
                    prt(`[prt.nodes.a]\ntype = "${type}"\n${key} = "yes"`),
                ).toThrowError("Invalid boolean value: yes");
            },
        );

        // the rollups-node is one entry
        it("should fail for a second reference node", () => {
            const config = `
                [prt.nodes.reference]
                type = "reference"

                [prt.nodes.node]
                type = "reference"
            `;
            expect(() => prt(config)).toThrowError(
                new InvalidPrtConfigError(
                    "only one entry is the reference node, and [prt.nodes.reference] already is",
                    "[prt.nodes.node]",
                ),
            );
        });

        it("should fail for a sentry on the reference node", () => {
            expect(() =>
                prt('[prt.nodes.reference]\ntype = "reference"\nsentry = true'),
            ).toThrowError(
                new InvalidPrtConfigError(
                    "the reference node can't be a sentry yet",
                    "[prt.nodes.reference]",
                ),
            );
        });

        it("should fail for an address or a key file on the reference node", () => {
            const reason =
                "the reference node takes no address or private_key_file: the CLI runs it on the devnet accounts";
            expect(() =>
                prt(
                    `[prt.nodes.reference]\ntype = "reference"\naddress = "${address("4")}"`,
                ),
            ).toThrowError(
                new InvalidPrtConfigError(reason, "[prt.nodes.reference]"),
            );
            expect(() =>
                prt(
                    '[prt.nodes.reference]\ntype = "reference"\nprivate_key_file = "node.key"',
                ),
            ).toThrowError(
                new InvalidPrtConfigError(reason, "[prt.nodes.reference]"),
            );
        });

        // only the rollups-node can read instead of claiming, for now
        it("should fail for claim on a sling node or an appointed entry", () => {
            expect(() =>
                prt('[prt.nodes.blue]\ntype = "sling"\nclaim = false'),
            ).toThrowError(
                new InvalidPrtConfigError(
                    "claim isn't supported on a sling node yet: it always claims",
                    "[prt.nodes.blue]",
                ),
            );
            expect(() =>
                prt(
                    `[prt.nodes.theirs]\nsentry = true\naddress = "${address("5")}"\nclaim = true`,
                ),
            ).toThrowError(
                new InvalidPrtConfigError(
                    'claim needs type = "reference": only the rollups-node can read instead of claiming',
                    "[prt.nodes.theirs]",
                ),
            );
        });

        // without a type the CLI runs nothing, so the entry must appoint
        it("should fail for an appointed entry without sentry = true", () => {
            expect(() =>
                prt(`[prt.nodes.theirs]\naddress = "${address("5")}"`),
            ).toThrowError(
                new InvalidPrtConfigError(
                    "an entry without a type is appointed only, so it needs sentry = true",
                    "[prt.nodes.theirs]",
                ),
            );
        });

        // the CLI reads a key only for a node it runs
        it("should fail for a private_key_file without a type", () => {
            expect(() =>
                prt(
                    `[prt.nodes.mine]\nsentry = true\naddress = "${address("4")}"\nprivate_key_file = "sentry.key"`,
                ),
            ).toThrowError(
                new InvalidPrtConfigError(
                    "private_key_file needs a type: the CLI only reads the key of a node it runs",
                    "[prt.nodes.mine]",
                ),
            );
        });

        it("should fail for an empty private_key_file", () => {
            expect(() =>
                prt('[prt.nodes.mine]\ntype = "sling"\nprivate_key_file = ""'),
            ).toThrowError(
                new InvalidPrtConfigError(
                    "private_key_file must name a file",
                    "[prt.nodes.mine]",
                ),
            );
        });

        it("should fail for a private_key_file that is not a string", () => {
            expect(() =>
                prt('[prt.nodes.mine]\ntype = "sling"\nprivate_key_file = 1'),
            ).toThrowError("Invalid string value: 1");
        });

        it("should accept an empty section", () => {
            expect(prt("[prt]")).toStrictEqual({ nodes: {} });
        });

        it("should return undefined when [prt] is not defined", () => {
            expect(parse([""]).prt).toBeUndefined();
        });

        it("should fail when the section is not a table", () => {
            expect(() => prt("prt = 42")).toThrowError(
                new InvalidTableError("[prt]", 42),
            );
        });

        it("should fail when nodes is not a table of tables", () => {
            expect(() => prt('[prt]\nnodes = "0x1234"')).toThrowError(
                new InvalidTableError("[prt.nodes]", "0x1234"),
            );
            expect(() => prt("[prt.nodes]\nfirst = 42")).toThrowError(
                new InvalidTableError("[prt.nodes.first]", 42),
            );
        });

        it("should checksum the addresses", () => {
            const config = `
                [prt.nodes.first]
                sentry = true
                address = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8"
            `;
            expect(prt(config)?.nodes.first?.address).toBe(
                "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
            );
        });

        it.each([
            ["sentry_manager", "[prt]"],
            ["address", "[prt.nodes.first]\nsentry = true"],
        ])("should fail when %s is not a valid address", (key, table) => {
            expect(() =>
                prt(`${table}\n${key} = "invalid_address"`),
            ).toThrowError(
                new InvalidAddressValueError("invalid_address", key),
            );
        });

        // the node refuses it, so the config does too
        it("should fail for the zero address", () => {
            expect(() =>
                prt(
                    `[prt.nodes.first]\nsentry = true\naddress = "${address("0")}"`,
                ),
            ).toThrowError(
                new InvalidPrtConfigError(
                    "address must not be the zero address",
                    "[prt.nodes.first]",
                ),
            );
        });

        it("should fail when two entries name the same address", () => {
            const config = `
                [prt.nodes.a]
                sentry = true
                address = "${address("4")}"

                [prt.nodes.b]
                type = "sling"

                [prt.nodes.c]
                type = "sling"
                address = "${address("4").toLowerCase()}"
            `;
            expect(() => prt(config)).toThrowError(
                new InvalidPrtConfigError(
                    `address ${address("4")} is also the address of [prt.nodes.a]`,
                    "[prt.nodes.c]",
                ),
            );
        });

        it("should fail for a type the CLI can't run", () => {
            expect(() =>
                prt('[prt.nodes.first]\ntype = "rollups-node"'),
            ).toThrowError(
                new InvalidPrtConfigError(
                    "type rollups-node isn't supported, expected one of: reference, sling, crisium",
                    "[prt.nodes.first]",
                ),
            );
        });

        it("should fail for an entry with neither type nor address", () => {
            expect(() => prt("[prt.nodes.idle]\nsentry = true")).toThrowError(
                new InvalidPrtConfigError(
                    "set a type for the CLI to run the node, or an address to appoint one run elsewhere",
                    "[prt.nodes.idle]",
                ),
            );
        });

        // the label is the key: a container name, and a position in file
        // order, which a parsed table keeps only for keys that aren't numbers
        it.each([
            ['"My Sentry"', "My Sentry"],
            ['"a/b"', "a/b"],
            ["10", "10"],
            ["_x", "_x"],
        ])("should fail for the label %s", (key, label) => {
            expect(() =>
                prt(`[prt.nodes.${key}]\ntype = "sling"`),
            ).toThrowError(
                new InvalidPrtConfigError(
                    `label "${label}" must start with a lowercase letter, then lowercase letters, digits, - or _`,
                    `[prt.nodes.${label}]`,
                ),
            );
        });

        it("should fail for an unknown key in [prt]", () => {
            expect(() => prt("[prt]\nmanager = 1")).toThrowError(
                "Unknown key 'manager' in [prt], expected one of: nodes, sentry_manager",
            );
        });

        it("should fail for an unknown key in an entry", () => {
            expect(() =>
                prt('[prt.nodes.first]\ntype = "sling"\nrole = "sentry"'),
            ).toThrowError(
                "Unknown key 'role' in [prt.nodes.first], expected one of: address, anomaly_handler, claim, dispute_policy, input_policy, kind, mode, private_key_file, sentry, type, warning_blocks",
            );
        });

        /**
         * a crisium entry: the Lua PRT player, a sentinel by default
         */
        describe("a crisium entry", () => {
            const entry = (keys: string) =>
                prt(`[prt.nodes.x]\ntype = "crisium"\n${keys}`)?.nodes.x;

            it("should default to a sentinel, with no account", () => {
                expect(entry("")).toStrictEqual({
                    type: "crisium",
                    sentry: false,
                    mode: "sentinel",
                });
            });

            it("should default a validator to the honest kind", () => {
                expect(entry('mode = "validator"')).toStrictEqual({
                    type: "crisium",
                    sentry: false,
                    mode: "validator",
                    kind: "honest",
                });
            });

            it("should keep every setting of a validator", () => {
                expect(
                    entry(
                        `mode = "validator"\nkind = "vandal"\ninput_policy = "safe"\ndispute_policy = 3\nanomaly_handler = "prt/alerts.lua"\naddress = "${address("4")}"\nprivate_key_file = "secrets/red.key"`,
                    ),
                ).toStrictEqual({
                    type: "crisium",
                    sentry: false,
                    address: address("4"),
                    privateKeyFile: "secrets/red.key",
                    mode: "validator",
                    kind: "vandal",
                    inputPolicy: "safe",
                    disputePolicy: 3,
                    anomalyHandler: "prt/alerts.lua",
                });
            });

            it("should keep a sentinel's settings, zero included", () => {
                expect(
                    entry(
                        'mode = "sentinel"\nwarning_blocks = 0\ninput_policy = 0\nanomaly_handler = "alerts.lua"',
                    ),
                ).toStrictEqual({
                    type: "crisium",
                    sentry: false,
                    mode: "sentinel",
                    warningBlocks: 0,
                    inputPolicy: 0,
                    anomalyHandler: "alerts.lua",
                });
            });

            // the handler is a module the player requires, so the file's name is its name
            it.each([
                ["prt/alerts.lua", "alerts.lua"],
                ["./prt/_v2.lua", "_v2.lua"],
                ["/opt/handlers/Alerts9.lua", "Alerts9.lua"],
            ])("should accept anomaly_handler %s", (file) => {
                expect(entry(`anomaly_handler = "${file}"`)).toMatchObject({
                    anomalyHandler: file,
                });
            });

            it.each([
                ['anomaly_handler = ""', "anomaly_handler must name a file"],
                [
                    'anomaly_handler = "prt/alerts.txt"',
                    'anomaly_handler must name a .lua file whose name is a Lua module name: letters, digits and _, got "alerts.txt"',
                ],
                [
                    'anomaly_handler = "prt/my.alerts.lua"',
                    'anomaly_handler must name a .lua file whose name is a Lua module name: letters, digits and _, got "my.alerts.lua"',
                ],
                [
                    'anomaly_handler = "alerts-v2.lua"',
                    'anomaly_handler must name a .lua file whose name is a Lua module name: letters, digits and _, got "alerts-v2.lua"',
                ],
                [
                    'anomaly_handler = "9alerts.lua"',
                    'anomaly_handler must name a .lua file whose name is a Lua module name: letters, digits and _, got "9alerts.lua"',
                ],
                [
                    'anomaly_handler = "prt/"',
                    'anomaly_handler must name a .lua file whose name is a Lua module name: letters, digits and _, got ""',
                ],
            ])("should reject %s", (keys, reason) => {
                expect(() => entry(keys)).toThrowError(
                    new InvalidPrtConfigError(reason, "[prt.nodes.x]"),
                );
            });

            it("should fail for an anomaly_handler that is not a string", () => {
                expect(() => entry("anomaly_handler = 1")).toThrowError(
                    "Invalid string value: 1",
                );
            });

            it.each([
                [
                    "sentry = true",
                    "a crisium node can't be a sentry: it submits no sentry claims",
                ],
                [
                    "claim = false",
                    'claim isn\'t supported on a crisium node: mode = "sentinel" reads instead of claiming',
                ],
                [
                    'kind = "vandal"',
                    'kind needs mode = "validator": a sentinel computes only honest claims',
                ],
                [
                    `address = "${address("4")}"`,
                    "a sentinel takes no address or private_key_file: it signs nothing",
                ],
                [
                    'private_key_file = "secrets/x.key"',
                    "a sentinel takes no address or private_key_file: it signs nothing",
                ],
                [
                    'mode = "validator"\nwarning_blocks = 5',
                    'warning_blocks needs mode = "sentinel": only a sentinel reports missed deadlines',
                ],
                [
                    'mode = "observer"',
                    "mode observer isn't supported, expected one of: sentinel, validator",
                ],
                [
                    'mode = "validator"\nkind = "quitter"',
                    "kind quitter isn't supported, expected one of: honest, vandal",
                ],
                [
                    "warning_blocks = -1",
                    "warning_blocks must be a whole number from 0 to 9007199254740991, got -1",
                ],
                [
                    "warning_blocks = 1.5",
                    "warning_blocks must be a whole number from 0 to 9007199254740991, got 1.5",
                ],
                [
                    'warning_blocks = "0"',
                    "warning_blocks must be a whole number from 0 to 9007199254740991, got 0",
                ],
                [
                    'input_policy = "latest"',
                    "input_policy latest isn't supported, expected safe, finalized or a number of blocks",
                ],
                [
                    "dispute_policy = -1",
                    "dispute_policy must be a whole number from 0 to 9007199254740991, got -1",
                ],
            ])("should reject %s", (keys, reason) => {
                expect(() => entry(keys)).toThrowError(
                    new InvalidPrtConfigError(reason, "[prt.nodes.x]"),
                );
            });

            it.each([
                ['type = "sling"\nmode = "sentinel"', "mode"],
                ['type = "reference"\nwarning_blocks = 1', "warning_blocks"],
                [
                    `sentry = true\naddress = "${address("4")}"\ninput_policy = "safe"`,
                    "input_policy",
                ],
                [
                    'type = "sling"\nanomaly_handler = "prt/alerts.lua"',
                    "anomaly_handler",
                ],
            ])(
                "should reject a crisium key on another entry: %s",
                (keys, key) => {
                    expect(() => prt(`[prt.nodes.a]\n${keys}`)).toThrowError(
                        new InvalidPrtConfigError(
                            `${key} needs type = "crisium"`,
                            "[prt.nodes.a]",
                        ),
                    );
                },
            );
        });
    });

    /**
     * accounts drive validation, before the machine is built
     */
    describe("when checking the accounts drive", () => {
        const check = (config: string) => () => parse([config]);

        it("should fail when [withdrawal] has no accounts drive", () => {
            expect(() => parse(["[withdrawal]"])).toThrowError(
                new InvalidWithdrawalConfigError(
                    "emergency withdrawal needs an accounts drive, mark a raw drive or an nvram with accounts_drive = true",
                ),
            );
        });

        it("should turn emergency withdrawal on with only a marked drive", () => {
            const config = parse([
                '[nvrams.accounts]\nsize = "4Mi"\naccounts_drive = true',
            ]);
            expect(getAccountsDrive(config)).toMatchObject({
                kind: "nvram",
                label: "accounts",
            });
            expect(config.withdrawal).toBeUndefined();
        });

        it("should fail when more than one drive is marked", () => {
            expect(
                check(`
                    [drives.a]
                    builder = "empty"
                    format = "raw"
                    size = "4MB"
                    accounts_drive = true

                    [nvrams.b]
                    size = "4Mi"
                    accounts_drive = true
                `),
            ).toThrowError(new MultipleAccountsDrivesError(["a", "b"]));
        });

        it("should fail for accounts_drive_size on an unmarked drive", () => {
            expect(
                check(`
                    [nvrams.state]
                    size = "8Mi"
                    accounts_drive_size = "4Mi"
                `),
            ).toThrowError(
                new InvalidAccountsDriveError(
                    "state",
                    "accounts_drive_size requires accounts_drive = true",
                ),
            );
        });

        it.each([
            ['builder = "empty"\nformat = "ext2"\nsize = "4MB"'],
            ['builder = "docker"'],
        ])("should fail for a drive with a filesystem: %s", (drive) => {
            expect(
                check(`[drives.accounts]\n${drive}\naccounts_drive = true`),
            ).toThrowError(
                new InvalidAccountsDriveError(
                    "accounts",
                    'it must not have a filesystem, use builder = "empty" and format = "raw", or declare it under [nvrams.accounts]',
                ),
            );
        });

        it("should fail for a mounted drive", () => {
            expect(
                check(`
                    [drives.accounts]
                    builder = "empty"
                    format = "raw"
                    size = "4MB"
                    mount = "/mnt/accounts"
                    accounts_drive = true
                `),
            ).toThrowError(
                new InvalidAccountsDriveError(
                    "accounts",
                    "it can't be mounted, remove 'mount' or set it to false",
                ),
            );
        });

        it("should suggest the next power of two for the size", () => {
            expect(
                check('[nvrams.accounts]\nsize = "3Mi"\naccounts_drive = true'),
            ).toThrowError(
                new InvalidAccountsDriveError(
                    "accounts",
                    'size 3145728 is not a power of two, use "4Mi", or set accounts_drive_size to keep the accounts at the beginning of a larger drive',
                ),
            );
        });

        it("should fail for a size that is a power of two in its low 32 bits only", () => {
            expect(
                check('[nvrams.accounts]\nsize = "6Gi"\naccounts_drive = true'),
            ).toThrowError(
                new InvalidAccountsDriveError(
                    "accounts",
                    'size 6442450944 is not a power of two, use "8Gi", or set accounts_drive_size to keep the accounts at the beginning of a larger drive',
                ),
            );
        });

        it("should accept a size that is not a power of two with accounts_drive_size", () => {
            expect(
                check(`
                    [nvrams.state]
                    size = "12Mi"
                    accounts_drive = true
                    accounts_drive_size = "4Mi"
                `),
            ).not.toThrow();
        });

        it("should fail for an accounts_drive_size that is not a power of two", () => {
            expect(
                check(`
                    [nvrams.state]
                    size = "12Mi"
                    accounts_drive = true
                    accounts_drive_size = "3Mi"
                `),
            ).toThrowError(
                new InvalidAccountsDriveError(
                    "state",
                    'accounts_drive_size 3145728 is not a power of two, use "4Mi"',
                ),
            );
        });

        it("should fail for an accounts_drive_size larger than the drive", () => {
            expect(
                check(`
                    [nvrams.state]
                    size = "4Mi"
                    accounts_drive = true
                    accounts_drive_size = "8Mi"
                `),
            ).toThrowError(
                new InvalidAccountsDriveError(
                    "state",
                    "accounts_drive_size 8388608 is larger than the drive itself (4194304 bytes)",
                ),
            );
        });

        it("should fail for a drive smaller than one account", () => {
            expect(() =>
                parse([
                    `
                    [nvrams.accounts]
                    size = "4Ki"
                    accounts_drive = true

                    [withdrawal]
                    account_size = "8Ki"
                    `,
                ]),
            ).toThrowError(
                new InvalidAccountsDriveError(
                    "accounts",
                    "size 4096 is smaller than one account of 8192 bytes",
                ),
            );
        });

        it("should leave the size of an nvram backed by an image to the build", () => {
            expect(
                check(
                    '[nvrams.accounts]\nfilename = "./accounts.raw"\naccounts_drive = true',
                ),
            ).not.toThrow();
        });
    });

    /**
     * [drives]
     */
    describe("when parsing [drives]", () => {
        it("should fail for drives that are not tables", () => {
            expect(() => parse(["drives = 42"])).toThrowError(
                new InvalidTableError("[drives]", 42),
            );
            expect(() => parse(['drives = "abc"'])).toThrowError(
                new InvalidTableError("[drives]", "abc"),
            );
            expect(() => parse(["drives.root = true"])).toThrowError(
                new InvalidTableError("[drives.root]", true),
            );
            expect(() => parse(["drives.root = 42"])).toThrowError(
                new InvalidTableError("[drives.root]", 42),
            );
        });

        it("should fail for an array of tables, which double brackets declare", () => {
            expect(() =>
                parse(['[[drives.root]]\nbuilder = "empty"\nsize = "1Mi"']),
            ).toThrowError(
                'Invalid [drives.root]: expected a table, got [{"builder":"empty","size":"1Mi"}]',
            );
        });

        it("should fail for invalid builder", () => {
            expect(() =>
                parse(['[drives.root]\nbuilder = "invalid"']),
            ).toThrowError(new InvalidBuilderError("invalid"));
            expect(() => parse(["[drives.root]\nbuilder = true"])).toThrowError(
                new InvalidBuilderError(true),
            );
            expect(() => parse(["[drives.root]\nbuilder = 10"])).toThrowError(
                new InvalidBuilderError(10),
            );
            expect(() => parse(["[drives.root]\nbuilder = {}"])).toThrowError(
                new InvalidBuilderError({}),
            );
        });

        it("should fail for invalid format", () => {
            expect(() =>
                parse(['[drives.root]\nformat = "invalid"']),
            ).toThrowError(new InvalidDriveFormatError("invalid"));
            expect(() => parse(["[drives.root]\nformat = true"])).toThrowError(
                new InvalidDriveFormatError(true),
            );
            expect(() => parse(["[drives.root]\nformat = 10"])).toThrowError(
                new InvalidDriveFormatError(10),
            );
            expect(() => parse(["[drives.root]\nformat = {}"])).toThrowError(
                new InvalidDriveFormatError({}),
            );
        });

        it("should fail for invalid filename extension", () => {
            const builderNone = `
                [drives.none]
                builder = "none"
                filename = "./games/doom.xyzfs"
                mount = "/usr/local/games/doom"
            `;
            expect(() => parse([builderNone])).toThrowError(
                new InvalidDriveFormatError(".xyzfs"),
            );
        });

        it("should fail for invalid mount", () => {
            expect(() => parse(["[drives.data]\nmount = 42"])).toThrowError(
                new InvalidStringValueError(42),
            );
        });

        it("should fail for invalid empty drive format", () => {
            expect(() =>
                parse(["[drives.data]\nbuilder = 'empty'\nformat = 42"]),
            ).toThrowError(new InvalidEmptyDriveFormatError(42));
        });

        // drive sizes read the same as nvram sizes
        it.each([
            ["4096", 4096],
            ['"4096"', 4096],
            ['"4Ki"', 4096],
            ['"4Mi"', 4194304],
            ['"4MiB"', 4194304],
            ['"4MB"', 4194304],
            ['"100Mb"', 104857600],
            ['"1Ti"', 2 ** 40],
            ['"1TB"', 2 ** 40],
            ['"1Pi"', 2 ** 50],
            ['"1PB"', 2 ** 50],
        ])("should parse drive size %s as %i bytes", (size, expected) => {
            const config = parse([
                `[drives.data]\nbuilder = "empty"\nsize = ${size}`,
                `[drives.root]\nextra_size = ${size}`,
            ]);
            expect(config.drives.data).toMatchObject({ size: expected });
            expect(config.drives.root).toMatchObject({ extraSize: expected });
        });

        it("should fail for an unparseable drive size", () => {
            expect(() =>
                parse(['[drives.data]\nbuilder = "empty"\nsize = "4XB"']),
            ).toThrowError(new InvalidBytesValueError("4XB"));
        });

        it.each([
            ['[drives.data]\nbuilder = "empty"\nsize = "1.1Ki"'],
            ['[drives.root]\nextra_size = "1.1Ki"'],
            ['[nvrams.input]\nsize = "1.1Ki"'],
            [
                '[nvrams.state]\nsize = "8Ki"\naccounts_drive = true\naccounts_drive_size = "1.1Ki"',
            ],
        ])(
            "should fail for a size that isn't a whole number of bytes: %s",
            (config) => {
                expect(() => parse([config])).toThrowError(
                    new InvalidBytesValueError("1.1Ki"),
                );
            },
        );

        it("should accept a fractional size that is a whole number of bytes", () => {
            expect(
                parse(['[drives.data]\nbuilder = "empty"\nsize = "1.5Ki"'])
                    .drives.data,
            ).toMatchObject({ size: 1536 });
        });

        // sizes are numbers, which can't hold every integer beyond 2^53 bytes (8 PiB)
        it("should fail for a drive size beyond 2^53 bytes", () => {
            expect(() =>
                parse(['[drives.data]\nbuilder = "empty"\nsize = "9PB"']),
            ).toThrowError(new InvalidBytesValueError("9PB"));
            // an integer that large is rejected by the TOML parser itself
            expect(() =>
                parse([
                    '[drives.data]\nbuilder = "empty"\nsize = 9007199254740993',
                ]),
            ).toThrow("cannot be represented losslessly");
        });
    });

    /**
     * [nvrams]
     */
    describe("when parsing [nvrams]", () => {
        it("should default to no nvrams", () => {
            expect(parse([""]).nvrams).toEqual({});
        });

        it("should fail for nvrams that are not tables", () => {
            expect(() => parse(["nvrams = 5"])).toThrowError(
                new InvalidTableError("[nvrams]", 5),
            );
            expect(() => parse(["nvrams.input = 5"])).toThrowError(
                new InvalidTableError("[nvrams.input]", 5),
            );
            expect(() =>
                parse(['[[nvrams.input]]\nsize = "4Ki"']),
            ).toThrowError(
                'Invalid [nvrams.input]: expected a table, got [{"size":"4Ki"}]',
            );
        });

        it("should parse a pristine nvram", () => {
            expect(parse(['[nvrams.input]\nsize = "4Ki"'])).toEqual({
                ...defaultConfig(),
                nvrams: {
                    input: {
                        filename: undefined,
                        size: 4096,
                        shared: undefined,
                        user: undefined,
                    },
                },
            });
        });

        it("should parse an nvram backed by an existing image", () => {
            expect(parse(['[nvrams.seed]\nfilename = "./seed.raw"'])).toEqual({
                ...defaultConfig(),
                nvrams: {
                    seed: {
                        filename: "./seed.raw",
                        size: undefined,
                        shared: undefined,
                        user: undefined,
                    },
                },
            });
        });

        it("should parse a shared nvram", () => {
            const config = `
                [nvrams.output]
                size = "4Ki"
                shared = true
                user = "dapp"
            `;
            expect(parse([config])).toEqual({
                ...defaultConfig(),
                nvrams: {
                    output: {
                        filename: undefined,
                        size: 4096,
                        shared: true,
                        user: "dapp",
                    },
                },
            });
        });

        it("should preserve the order of the nvrams", () => {
            const config = `
                [nvrams.output]
                size = "4Ki"

                [nvrams.input]
                size = "4Ki"
            `;
            expect(Object.keys(parse([config]).nvrams)).toEqual([
                "output",
                "input",
            ]);
        });

        it.each([
            ["4096", 4096],
            ['"4096"', 4096],
            ['"4Ki"', 4096],
            ['"4KiB"', 4096],
            ['"4kb"', 4096],
            ['"1Mi"', 1048576],
            ['"1Mb"', 1048576],
            ['"1Ti"', 2 ** 40],
            ['"1PB"', 2 ** 50],
        ])("should parse size %s as %i bytes", (size, expected) => {
            expect(
                parse([`[nvrams.input]\nsize = ${size}`]).nvrams.input.size,
            ).toEqual(expected);
        });

        it("should fail when neither size nor filename is defined", () => {
            expect(() => parse(["[nvrams.input]"])).toThrowError(
                new MissingNvramSourceError("input"),
            );
            expect(() => parse(["[nvrams.input]\nshared = true"])).toThrowError(
                new MissingNvramSourceError("input"),
            );
        });

        it("should fail for a size that is not a multiple of 4Ki", () => {
            expect(() => parse(['[nvrams.input]\nsize = "5Ki"'])).toThrowError(
                new InvalidNvramSizeError("input", 5120),
            );
            expect(() => parse(["[nvrams.input]\nsize = 0"])).toThrowError(
                new InvalidNvramSizeError("input", 0),
            );
        });

        it("should fail for an unparseable size", () => {
            expect(() => parse(['[nvrams.input]\nsize = "abc"'])).toThrowError(
                new InvalidBytesValueError("abc"),
            );
            expect(() => parse(["[nvrams.input]\nsize = true"])).toThrowError(
                new InvalidBytesValueError(true),
            );
        });

        it("should fail for more than 8 nvrams", () => {
            const config = Array.from(
                { length: 9 },
                (_, i) => `[nvrams.n${i}]\nsize = "4Ki"`,
            ).join("\n");
            expect(() => parse([config])).toThrowError(
                new TooManyNvramsError(9),
            );
        });

        it("should fail when a label is used by both a drive and an nvram", () => {
            const config = `
                [drives.data]
                builder = "empty"
                size = "100Mb"

                [nvrams.data]
                size = "4Ki"
            `;
            expect(() => parse([config])).toThrowError(
                new DuplicateLabelError("data"),
            );
        });

        it("should fail for the root label, which is always a drive", () => {
            expect(() => parse(['[nvrams.root]\nsize = "4Ki"'])).toThrowError(
                new DuplicateLabelError("root"),
            );
        });

        it("should fail for invalid shared and user values", () => {
            expect(() =>
                parse(['[nvrams.input]\nsize = "4Ki"\nshared = 42']),
            ).toThrowError(new InvalidBooleanValueError(42));
            expect(() =>
                parse(['[nvrams.input]\nsize = "4Ki"\nuser = 42']),
            ).toThrowError(new InvalidStringValueError(42));
        });
    });

    /**
     * accounts_drive
     */
    describe("when parsing the accounts drive marker", () => {
        it("should find a marked raw drive", () => {
            const config = parse([
                `
                [drives.accounts]
                builder = "empty"
                format = "raw"
                size = "4Mi"
                accounts_drive = true
                `,
            ]);
            expect(config.drives.accounts).toMatchObject({
                accountsDrive: true,
            });
            expect(getAccountsDrive(config)).toMatchObject({
                kind: "flash_drive",
                label: "accounts",
            });
        });

        it("should find a marked nvram with the accounts at its beginning", () => {
            const config = parse([
                `
                [nvrams.state]
                size = "12Mi"
                accounts_drive = true
                accounts_drive_size = "4Mi"
                `,
            ]);
            expect(config.nvrams.state).toMatchObject({
                accountsDrive: true,
                accountsDriveSize: 4 * 1024 * 1024,
            });
            expect(getAccountsDrive(config)).toMatchObject({
                kind: "nvram",
                label: "state",
            });
        });

        it("should leave the marker out of unmarked drives and nvrams", () => {
            const config = parse(['[nvrams.input]\nsize = "4Ki"']);
            expect(config.drives.root).not.toHaveProperty("accountsDrive");
            expect(config.nvrams.input).not.toHaveProperty("accountsDrive");
            expect(getAccountsDrive(config)).toBeUndefined();
        });

        it("should fail for an invalid marker", () => {
            expect(() =>
                parse(['[nvrams.input]\nsize = "4Ki"\naccounts_drive = 1']),
            ).toThrowError(new InvalidBooleanValueError(1));
        });
    });

    /**
     * field types
     */
    describe("when parsing fields types", () => {
        it("should fail for invalid boolean value", () => {
            expect(() =>
                parse(["[machine]\nuse_docker_env = 42"]),
            ).toThrowError(new InvalidBooleanValueError(42));
        });

        it("should fail for invalid number value", () => {
            expect(() => parse(["[machine]\nmax_mcycle = 'abc'"])).toThrowError(
                new InvalidNumberValueError("abc"),
            );
        });

        it("should fail for invalid string value", () => {
            const invalidTarDrive = `
                [drives.data]
                builder = "tar"
                filename = 42 # invalid
                format = "ext2"
            `;
            expect(() => parse([invalidTarDrive])).toThrowError(
                new InvalidStringValueError(42),
            );
        });

        it("should fail for invalid bytes value", () => {
            const invalidTarDrive = `
                [drives.data]
                builder = "tar"
                extra_size = "abc"
                filename = "data.tar"
                format = "ext2"
            `;
            expect(() => parse([invalidTarDrive])).toThrowError(
                new InvalidBytesValueError("abc"),
            );
        });

        it("should pass for valid bytes value", () => {
            // nukmber
            expect(() =>
                parse([
                    `[drives.data]
                    builder = "directory"
                    directory = "/data"
                    extra_size = 128
                    `,
                ]),
            ).not.toThrow();
            // string
            expect(() =>
                parse([
                    `[drives.data]
                    builder = "directory"
                    directory = "/data"
                    extra_size = "128MB"
                    `,
                ]),
            ).not.toThrow();
            // bigint
            const bigInt = BigInt(128);
            expect(() =>
                parse([
                    `[drives.data]
                    builder = "directory"
                    directory = "/data"
                    extra_size = ${bigInt}
                    `,
                ]),
            ).not.toThrow();
        });

        it("should fail for invalid optional boolean value", () => {
            expect(() =>
                parse(["[machine]\nassert_rolling_template = 42"]),
            ).toThrowError(new InvalidBooleanValueError(42));
        });

        it("should fail when required field is not defined", () => {
            const invalidDirectoryDrive = `
                [drives.data]
                builder = "directory"
                # directory = '' # required
            `;
            expect(() => parse([invalidDirectoryDrive])).toThrowError(
                new RequiredFieldError("directory"), //XXX: how to know which field was required
            );
        });
    });

    /**
     * unknown keys
     */
    describe("when a key is unknown", () => {
        it("should fail for an unknown key at the top level", () => {
            expect(() =>
                parse(['[drive.root]\nbuilder = "docker"']),
            ).toThrowError(
                "Unknown key 'drive' at the top level, expected one of: drives, machine, nvrams, prt, sdk, withdrawal",
            );
        });

        it("should fail for an unknown key in [machine]", () => {
            expect(() =>
                parse(["[machine]\nassert_rolling_update = true"]),
            ).toThrowError(
                "Unknown key 'assert_rolling_update' in [machine], expected one of: assert_rolling_template, boot_args, entrypoint, env, env_file, max_mcycle, ram_image, ram_length, use_docker_env, use_docker_workdir, user",
            );
        });

        it("should fail for an unknown key in [nvrams.<label>]", () => {
            expect(() =>
                parse(['[nvrams.input]\nsize = "4Ki"\nlength = "4Ki"']),
            ).toThrowError(
                "Unknown key 'length' in [nvrams.input], expected one of: accounts_drive, accounts_drive_size, filename, shared, size, user",
            );
        });

        it("should fail for an unknown key in [withdrawal]", () => {
            const config = `
                [nvrams.accounts]
                size = "4Mi"
                accounts_drive = true

                [withdrawal]
                log2_max_num_of_accounts = 20
            `;
            expect(() => parse([config])).toThrowError(
                "Unknown key 'log2_max_num_of_accounts' in [withdrawal], expected one of: account_size, guardian, withdrawal_output_builder",
            );
        });

        it("should fail for an unknown key in [drives.<name>]", () => {
            expect(() => parse(['[drives.root]\nsise = "1Gi"'])).toThrowError(
                "Unknown key 'sise' in [drives.root] (builder = \"docker\" by default), expected one of: accounts_drive, accounts_drive_size, build_args, builder, cache_from, cache_to, context, dockerfile, extra_size, format, image, mount, shared, tags, target, user",
            );
        });

        it.each([
            [
                'builder = "empty"\nsize = "1Mi"\nextra_size = "1Mi"',
                "extra_size",
                '"empty"',
            ],
            [
                'builder = "none"\nfilename = "./data.ext2"\nformat = "ext2"',
                "format",
                '"none"',
            ],
            [
                'builder = "directory"\ndirectory = "./data"\ndockerfile = "Dockerfile"',
                "dockerfile",
                '"directory"',
            ],
            [
                'builder = "tar"\nfilename = "data.tar"\nsize = "1Mi"',
                "size",
                '"tar"',
            ],
            // the builder is docker when omitted, which the message says
            ['size = "1Mi"', "size", '"docker" by default'],
        ])(
            "should fail for a key of another builder: %s",
            (drive, key, builder) => {
                const check = () => parse([`[drives.data]\n${drive}`]);
                expect(check).toThrow(UnknownConfigKeyError);
                expect(check).toThrow(
                    `Unknown key '${key}' in [drives.data] (builder = ${builder})`,
                );
            },
        );

        it("should list every unknown key of a table", () => {
            expect(() => parse(["[machine]\nfoo = 1\nbar = 2"])).toThrow(
                "Unknown keys 'foo', 'bar' in [machine]",
            );
        });

        it("should fail for [withdrawal.config], which is no longer read", () => {
            const config = `
                [withdrawal.config]
                guardian = "0x1111111111111111111111111111111111111111"
            `;
            expect(() => parse([config])).toThrow(
                "Unknown key 'config' in [withdrawal]",
            );
        });

        it("should check the files merged with -c as one", () => {
            expect(() =>
                parse([
                    '[drives.root]\nbuilder = "docker"',
                    '[drives.root]\nsise = "1Gi"',
                ]),
            ).toThrow("Unknown key 'sise' in [drives.root]");
        });

        it("should reject the keys of a builder a later file replaces", () => {
            // merging can't unset the first file's keys
            expect(() =>
                parse([
                    '[drives.root]\ndockerfile = "backend/Dockerfile"',
                    '[drives.root]\nbuilder = "none"\nfilename = "./rootfs.ext2"',
                ]),
            ).toThrow(
                "Unknown key 'dockerfile' in [drives.root] (builder = \"none\")",
            );
        });

        it("should report an invalid builder before the keys", () => {
            expect(() =>
                parse(['[drives.root]\nbuilder = "invalid"\nsise = 1']),
            ).toThrowError(new InvalidBuilderError("invalid"));
        });

        it.each([
            // not MissingNvramSourceError
            ['[nvrams.input]\nlength = "4Ki"', "length"],
            // not InvalidBooleanValueError
            ["[machine]\nuse_docker_env = 42\nfoo = 1", "foo"],
        ])("should check the keys before the values: %s", (config, key) => {
            expect(() => parse([config])).toThrow(`Unknown key '${key}'`);
        });

        it("should keep drive names, nvram labels and env variable names free", () => {
            const config = `
                [drives.sise]
                builder = "empty"
                size = "1Mi"

                [nvrams.length]
                size = "4Ki"

                [machine.env]
                sise = "1"
            `;
            expect(() => parse([config])).not.toThrow();
        });
    });
});
