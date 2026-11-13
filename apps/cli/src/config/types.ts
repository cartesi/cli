import type { Address } from "viem";

/**
 * Configuration for drives of a Cartesi Machine. A drive may already exist or be built by a builder
 */
export type Builder = "directory" | "docker" | "empty" | "none" | "tar";
export type DriveFormat = "ext2" | "sqfs";

export type ImageInfo = {
    cmd: string[];
    entrypoint: string[];
    env: string[];
    workdir: string;
};

export type DriveResult = ImageInfo | undefined;

export type DirectoryDriveConfig = {
    builder: "directory";
    extraSize: number; // default is 0 (no extra size)
    format: DriveFormat;
    directory: string; // required
};

export type DockerDriveConfig = {
    builder: "docker";
    buildArgs: string[]; // default is empty array
    cacheFrom: string[]; // default is empty array
    cacheTo: string[]; // default is empty array
    context: string;
    dockerfile: string;
    extraSize: number; // default is 0 (no extra size)
    format: DriveFormat;
    image?: string; // default is to build an image from a Dockerfile
    tags: string[]; // default is empty array
    target?: string; // default is last stage of multi-stage
};

export type EmptyDriveConfig = {
    builder: "empty";
    format: "ext2" | "raw";
    size: number; // in bytes
};

export type ExistingDriveConfig = {
    builder: "none";
    filename: string; // required
    format: DriveFormat;
};

export type TarDriveConfig = {
    builder: "tar";
    filename: string; // required
    format: DriveFormat;
    extraSize: number; // default is 0 (no extra size)
};

/**
 * Marks the drive or nvram that holds the accounts of emergency withdrawal, whose layout is
 * derived from the built machine.
 */
export type AccountsDriveMarker = {
    accountsDrive?: boolean; // holds the accounts of emergency withdrawal
    accountsDriveSize?: number; // accounts only in this many bytes at the beginning, default is all of it
};

export type DriveConfig = (
    | DirectoryDriveConfig
    | DockerDriveConfig
    | EmptyDriveConfig
    | ExistingDriveConfig
    | TarDriveConfig
) &
    AccountsDriveMarker & {
        mount?: string | boolean; // default given by cartesi-machine
        shared?: boolean; // default given by cartesi-machine
        user?: string; // default given by cartesi-machine
    };

/**
 * Configuration for an NVRAM of a Cartesi Machine. Unlike a flash drive, an nvram is a raw
 * range of bytes exposed to the guest as a /dev/uio* device, with no filesystem and no mount
 * point. Either `size` or `filename` must be defined.
 */
export type NvramConfig = AccountsDriveMarker & {
    filename?: string; // path to an existing raw image with the initial contents
    size?: number; // in bytes, a positive multiple of 4Ki
    shared?: boolean; // default given by cartesi-machine
    user?: string; // default given by cartesi-machine
};

export type MachineConfig = {
    assertRollingTemplate?: boolean; // default given by cartesi-machine
    bootargs: string[];
    entrypoint?: string;
    env: Record<string, string>; // explicit environment variables injected into cartesi-machine ENV
    envFile?: string; // path to a .env file with environment variables injected into cartesi-machine ENV
    maxMCycle?: bigint; // default given by cartesi-machine
    ramLength: string;
    ramImage?: string; // default given by cartesi-machine
    useDockerEnv: boolean; // inject docker image ENV into cartesi-machine ENV
    useDockerWorkdir: boolean; // inject docker image WORKDIR into cartesi-machine WORKDIR
    user?: string; // default given by cartesi-machine
};

/**
 * Configuration for Emergercy-withdrawals that will be passed down to the
 * cartesi-rollups-cli. This is a All or nothing kind of configuration.
 * The properties are kept snake_case to match the expected input in the cartesi-rollups-cli.
 */
export type WithdrawalConfig = {
    guardian: Address;
    log2_leaves_per_account: number;
    log2_max_num_of_accounts: number;
    accounts_drive_start_index: number;
    withdrawal_output_builder: Address;
};

/**
 * The optional [withdrawal] section of an application with an accounts drive. The accounts
 * drive layout is derived from the built machine; these keys override the defaults.
 */
export type WithdrawalOptions = {
    guardian?: Address; // default is a devnet account
    withdrawal_output_builder?: Address; // default is the devnet TestUsdWithdrawalOutputBuilder
    account_size?: number; // in bytes, default is 32
};

/**
 * The node of a [prt.nodes.<label>] entry: the rollups-node itself (`reference`, the one
 * entry that is implied when omitted), a Dave sling node the CLI runs, or crisium, the Lua
 * PRT player of the machine-emulator recipes, run from the runtime image.
 */
export type PrtNodeType = "reference" | "sling" | "crisium";

/** How a crisium node takes part: watching and reporting, or claiming and disputing. */
export type CrisiumMode = "sentinel" | "validator";

/** What a crisium validator plays: the honest player, or the vandal, a scripted adversary. */
export type CrisiumKind = "honest" | "vandal";

/** When crisium acts on a block: at a depth, or at the chain's safe or finalized tag. */
export type CrisiumPolicy = "safe" | "finalized" | number;

/**
 * The settings of a crisium entry, each one an option of the player. Only `mode`, and `kind`
 * for a validator, gets a default here: the others stay unset so the player's own apply.
 */
export type CrisiumSettings = {
    mode: CrisiumMode; // default sentinel, which signs nothing and takes no account
    kind?: CrisiumKind; // validator only, default honest
    warningBlocks?: number; // sentinel only: blocks before a deadline to warn at, default 10
    inputPolicy?: CrisiumPolicy; // when an input counts, default finalized
    disputePolicy?: CrisiumPolicy; // when a tournament event counts, default 4 blocks deep
    /**
     * A Lua module the player calls with each anomaly's kind and message, instead of printing
     * it: the path of a `.lua` file, relative to the directory `cartesi run` runs in, like
     * `privateKeyFile`. The file's directory is mounted into the node, so the module may
     * `require` helpers next to it; keeping it in a subdirectory keeps the mount to that
     * directory.
     */
    anomalyHandler?: string;
};

/**
 * One [prt.nodes.<label>] entry: a PRT validator, which joins tournaments, stages and accepts
 * results. `sentry` is the optional extra: the address holds a slot on the application's
 * DaveConsensus and submits a sentry claim per epoch. The label is the key and names the
 * container of a node the CLI runs. Without a `type` the entry is appointed only. The crisium
 * settings are set on a crisium entry only.
 */
export type PrtNode = {
    type?: PrtNodeType;
    sentry: boolean; // default false
    claim?: boolean; // the reference node only: false runs it in reader mode, default true
    address?: Address; // required without a type; with one, the PRT pool by default
    privateKeyFile?: string; // the entry's own key, for a node the CLI runs; sets the address
} & Partial<CrisiumSettings>;

/**
 * The optional [prt] section, used by `cartesi run --prt` to deploy the application's
 * DaveConsensus with sentries.
 */
export type PrtOptions = {
    sentryManager?: Address; // may rotate sentries, default is none
    nodes: Record<string, PrtNode>; // in file order, which sets sentry IDs and pool accounts
};

/** Block used by the node when fetching new blocks. */
export type DefaultBlock = "latest" | "safe" | "finalized";

export const DEFAULT_BLOCKS: readonly DefaultBlock[] = [
    "latest",
    "safe",
    "finalized",
];

/**
 * Configuration of the local development environment started by `cartesi run`.
 *
 * Every field is optional: it defines a project level default for the
 * equivalent command line option, which always takes precedence when given.
 */
export type RunConfig = {
    /**
     * Interval between blocks, in seconds.
     * @default 2
     */
    blockTime?: number;

    /**
     * Number of blocks between a claim being submitted and accepted
     * (Authority/Quorum only).
     * @default 0
     */
    claimStagingPeriod?: number;

    /** Number of cpu limits for the rollups-node. */
    cpus?: number;

    /**
     * Block used when fetching new blocks.
     * @default "latest"
     */
    defaultBlock?: DefaultBlock;

    /**
     * Length of an epoch, in blocks.
     * @default 720
     */
    epochLength?: number;

    /** Block number to fork from. */
    forkBlockNumber?: number;

    /** RPC URL to fork from. */
    forkUrl?: string;

    /** Memory limit for the rollups-node, in MB. */
    memory?: number;

    /**
     * Port to listen on.
     * @default first free port from 6751
     */
    port?: number;

    /**
     * Name of the project, used by docker compose and by the rollups node.
     * @default basename of the current working directory
     */
    projectName?: string;

    /**
     * Deploy the application with PRT consensus.
     * @default false
     */
    prt?: boolean;

    /** Version of the Cartesi Rollups Runtime to use. */
    runtimeVersion?: string;

    /**
     * Optional services to start. The single value `all` starts every optional
     * service.
     * @default []
     */
    services?: string[];

    /**
     * Increase the log level of the environment services.
     * @default false
     */
    verbose?: boolean;
};

export type Config = {
    drives: Record<string, DriveConfig>;
    machine: MachineConfig;
    nvrams: Record<string, NvramConfig>;
    prt?: PrtOptions;
    run: RunConfig;
    sdk: string;
    withdrawal?: WithdrawalOptions;
};
