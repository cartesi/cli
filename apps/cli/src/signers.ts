import { type Address, type Hex, isAddressEqual } from "viem";
import { mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { BUNDLER_FUNDER_SERVICE } from "./compose/bundler.js";
import { getDevnetAccount } from "./devnet/accounts.js";
import {
    BUNDLER_EXECUTOR_INDEXES,
    BUNDLER_UTILITY_INDEX,
    DEVNET_ACCOUNTS,
    DEVNET_MNEMONIC,
    GUARDIAN_INDEX,
    NODE_PRT_SIGNER_INDEX,
    NODE_SIGNER_INDEX,
    SENDER_INDEX,
} from "./devnet/constants.js";
import type { PrtNodeSource, ResolvedPrt } from "./prt.js";

/** What a run uses, which decides the roles the CLI signs with on it. */
export type RunRoles = {
    /** `--prt` */
    prt: boolean;
    /** whether the rollups-node claims, the reference entry's `claim` */
    claim: boolean;
    /** `--services` */
    services: readonly string[];
    /** whether the guardian is the CLI's devnet account, see `usesDevnetGuardian` */
    defaultGuardian: boolean;
};

/** A role the CLI gives a devnet account of its pool. */
export type CliRole = {
    id: string;
    description: string;
    /** its devnet accounts, in the CLI pool */
    indexes: readonly number[];
    /** the run option the role needs, if any */
    when?: string;
    /** whether a run with these settings uses the role */
    uses: (run: RunRoles) => boolean;
    /**
     * the compose service that funds the role's accounts before its own service starts, if
     * any; `cartesi run` funds the accounts of the other roles
     */
    funder?: string;
};

/**
 * The roles the CLI signs with by default, and their devnet accounts. `cartesi run` funds the
 * accounts of the roles it uses.
 */
export const CLI_ROLES: readonly CliRole[] = [
    {
        id: "node",
        description:
            "rollups-node signer: deploys, claims, pays withdraw and refund gas",
        indexes: [NODE_SIGNER_INDEX],
        uses: () => true,
    },
    {
        id: "node-prt",
        description: "rollups-node PRT signer",
        indexes: [NODE_PRT_SIGNER_INDEX],
        when: "--prt",
        uses: ({ claim, prt }) => prt && claim,
    },
    {
        id: "guardian",
        description: "withdrawal guardian, can foreclose the application",
        indexes: [GUARDIAN_INDEX],
        uses: ({ defaultGuardian }) => defaultGuardian,
    },
    {
        id: "bundler",
        description: "bundler utility and executor keys",
        indexes: [BUNDLER_UTILITY_INDEX, ...BUNDLER_EXECUTOR_INDEXES],
        when: "--services bundler",
        uses: ({ services }) => services.includes("bundler"),
        funder: BUNDLER_FUNDER_SERVICE,
    },
];

/** The devnet accounts `cartesi run` funds: those of the roles it uses, but no funder funds. */
export const cliAccountsToFund = (run: RunRoles): Address[] =>
    CLI_ROLES.filter(
        (role) => role.uses(run) && role.funder === undefined,
    ).flatMap(({ indexes }) =>
        indexes.map((index) => getDevnetAccount(index).address),
    );

/** The devnet account of the mock paymaster, which the SDK sets. */
const PAYMASTER_INDEX = 1;

/** The account ranges of a role, as the help prints them: `devnet accounts 34-39`. */
const describeIndexes = (indexes: readonly number[]): string =>
    indexes.length === 1
        ? `devnet account ${indexes[0]}`
        : `devnet accounts ${indexes[0]}-${indexes[indexes.length - 1]}`;

/** A role `cartesi accounts` lists, as its help describes it. */
export type AccountRole = {
    id: string;
    description: string;
    /** the default account, or what decides it */
    account: string;
};

/** Every role `cartesi accounts` lists, in the order it lists them. */
export const ACCOUNT_ROLES: readonly AccountRole[] = [
    ...CLI_ROLES.map(({ description, id, indexes, when }) => ({
        id,
        description: when ? `${description}, with ${when}` : description,
        account: describeIndexes(indexes),
    })),
    {
        id: "sender",
        description: "default sender of cartesi send and deposit",
        account: describeIndexes([SENDER_INDEX]),
    },
    {
        id: "paymaster",
        description: "mock paymaster signer, with --services paymaster",
        account: `${describeIndexes([PAYMASTER_INDEX])} (SDK)`,
    },
    {
        id: "prt.<label>",
        description: "the account a [prt.nodes.<label>] entry plays PRT with",
        account: "",
    },
];

/** Where the account of a role comes from. */
export type CliAccountSource =
    /** the CLI's default devnet account */
    | { kind: "default"; index: number }
    /** the node's signer variables, and the mnemonic account index they pick */
    | { kind: "env"; variables: string[]; index?: number }
    /** a key of cartesi.toml */
    | { kind: "config"; key: string }
    /** a devnet account the SDK picks */
    | { kind: "sdk"; index: number }
    | PrtNodeSource;

/** An account the CLI signs with or funds, and where it comes from. */
export type CliAccount = {
    /** the role id: `node`, `guardian`, `prt.<label>`, ... */
    role: string;
    /** none for a role that signs nothing */
    address?: Address;
    source: CliAccountSource;
    /** whether the CLI funds the account */
    funded: boolean;
    /** the option that brings the role in, if any */
    when?: string;
    /** other ids of the same role, such as the reference node's `prt.<label>` */
    aliases?: string[];
    /** why a role signs nothing */
    note?: string;
};

type Environment = Readonly<Record<string, string | undefined>>;

/** The node's signer variables, after their prefix. */
const AUTH_SUFFIXES = [
    "KIND",
    "MNEMONIC",
    "MNEMONIC_FILE",
    "MNEMONIC_ACCOUNT_INDEX",
    "PRIVATE_KEY",
    "PRIVATE_KEY_FILE",
] as const;

export type AuthPrefix = "CARTESI_AUTH_" | "CARTESI_PRT_AUTH_";

/** The index the rollups-node picks in a mnemonic of the developer's own. */
const NODE_DEFAULT_INDEX: Record<AuthPrefix, number> = {
    CARTESI_AUTH_: 0,
    CARTESI_PRT_AUTH_: 6,
};

const mnemonicAddress = (mnemonic: string, index: number): Address =>
    mnemonic === DEVNET_MNEMONIC && index < DEVNET_ACCOUNTS
        ? getDevnetAccount(index).address
        : mnemonicToAccount(mnemonic, { addressIndex: index }).address;

/**
 * The account a rollups-node signer signs with, following the node's rules on the variables
 * of the host, over the CLI's defaults: the devnet mnemonic at `cliIndex` while the host
 * sets no mnemonic of its own. No `_KIND` means a mnemonic, even when a private key is set;
 * an inline value comes before its file; file contents are trimmed; a key may lack `0x`; an
 * empty variable is unset. The `mnemonic_file` and `private_key_file` kinds, which the CLI's
 * own signer lookup takes, read as `mnemonic` and `private_key`.
 * @param readFile reads a `_FILE` variable's file
 * @throws when the variables name another signer kind, a private key without its value, or
 * an account index that isn't a whole number
 */
export const resolveAuthSigner = (options: {
    env: Environment;
    prefix: AuthPrefix;
    cliIndex: number;
    readFile: (path: string) => string;
}): { address: Address; source: CliAccountSource } => {
    const { cliIndex, env, prefix, readFile } = options;
    const value = (suffix: (typeof AUTH_SUFFIXES)[number]) => {
        const set = env[`${prefix}${suffix}`];
        return set === undefined || set === "" ? undefined : set;
    };
    const variables = AUTH_SUFFIXES.filter(
        (suffix) => value(suffix) !== undefined,
    ).map((suffix) => `${prefix}${suffix}`);
    if (variables.length === 0) {
        return {
            address: getDevnetAccount(cliIndex).address,
            source: { kind: "default", index: cliIndex },
        };
    }
    const read = (suffix: (typeof AUTH_SUFFIXES)[number]) => {
        const inline = value(suffix);
        if (inline !== undefined) {
            return inline;
        }
        const file = value(`${suffix}_FILE` as (typeof AUTH_SUFFIXES)[number]);
        return file === undefined ? undefined : readFile(file).trim();
    };

    const kind = value("KIND") ?? "mnemonic";
    if (kind === "private_key" || kind === "private_key_file") {
        const key = read("PRIVATE_KEY");
        if (key === undefined) {
            throw new Error(
                `${prefix}KIND is private_key, but neither ${prefix}PRIVATE_KEY nor ${prefix}PRIVATE_KEY_FILE is set`,
            );
        }
        const hex = (key.startsWith("0x") ? key : `0x${key}`) as Hex;
        return {
            address: privateKeyToAccount(hex).address,
            source: { kind: "env", variables },
        };
    }
    if (kind !== "mnemonic" && kind !== "mnemonic_file") {
        throw new Error(
            `${prefix}KIND=${kind} isn't supported here, only mnemonic and private_key`,
        );
    }

    const own = read("MNEMONIC");
    const setIndex = value("MNEMONIC_ACCOUNT_INDEX");
    // digits only, as the node parses it: no sign, hex or exponent
    if (setIndex !== undefined && !/^\d+$/.test(setIndex)) {
        throw new Error(
            `${prefix}MNEMONIC_ACCOUNT_INDEX=${setIndex} isn't an account index`,
        );
    }
    const index =
        setIndex !== undefined
            ? Number(setIndex)
            : own === undefined
              ? cliIndex
              : NODE_DEFAULT_INDEX[prefix];
    return {
        address: mnemonicAddress(own ?? DEVNET_MNEMONIC, index),
        source: { kind: "env", variables, index },
    };
};

/**
 * The accounts the CLI signs with or funds, one per role and per account, and where each
 * comes from: its default devnet account, the node's signer variables or cartesi.toml.
 * Needs no running environment.
 * @param options.env the host's CARTESI_ variables
 * @param options.withdrawal the emergency withdrawal, with its [withdrawal].guardian if set;
 * none without an accounts drive
 * @param options.prt the resolved [prt] entries, if any
 * @param options.readFile reads the file a `_FILE` variable names
 * @returns the accounts, and warnings about them
 */
export const resolveCliAccounts = (options: {
    env: Environment;
    withdrawal?: { guardian?: Address };
    prt?: ResolvedPrt;
    readFile: (path: string) => string;
}): { accounts: CliAccount[]; warnings: string[] } => {
    const { env, prt, readFile, withdrawal } = options;
    const warnings: string[] = [];
    // `cartesi run` funds the node's pool accounts, whatever the variables say
    const funds = (address: Address, index: number) =>
        isAddressEqual(address, getDevnetAccount(index).address);

    const node = resolveAuthSigner({
        cliIndex: NODE_SIGNER_INDEX,
        env,
        prefix: "CARTESI_AUTH_",
        readFile,
    });
    const referenceAlias =
        prt?.reference.label !== undefined
            ? { aliases: [`prt.${prt.reference.label}`] }
            : {};
    const nodePrt: CliAccount =
        prt?.reference.claim === false
            ? {
                  role: "node-prt",
                  source: { kind: "none" },
                  funded: false,
                  when: "--prt",
                  ...referenceAlias,
                  note: `[prt.nodes.${prt.reference.label}] has claim = false: the rollups-node reads, with no PRT signer`,
              }
            : (() => {
                  const signer = resolveAuthSigner({
                      cliIndex: NODE_PRT_SIGNER_INDEX,
                      env,
                      prefix: "CARTESI_PRT_AUTH_",
                      readFile,
                  });
                  return {
                      role: "node-prt",
                      ...signer,
                      funded: funds(signer.address, NODE_PRT_SIGNER_INDEX),
                      when: "--prt",
                      ...referenceAlias,
                  };
              })();
    if (
        nodePrt.address !== undefined &&
        isAddressEqual(node.address, nodePrt.address)
    ) {
        warnings.push(
            `node and node-prt both sign with ${node.address}, which the rollups-node refuses: give them different accounts`,
        );
    }

    const devnetAccount = (
        role: string,
        index: number,
        rest: Partial<CliAccount> = {},
    ): CliAccount => ({
        role,
        address: getDevnetAccount(index).address,
        source: { kind: "default", index },
        funded: true,
        ...rest,
    });

    const accounts: CliAccount[] = [
        {
            role: "node",
            ...node,
            funded: funds(node.address, NODE_SIGNER_INDEX),
        },
        nodePrt,
        withdrawal === undefined
            ? {
                  role: "guardian",
                  source: { kind: "none" },
                  funded: false,
                  note: "no accounts drive, so no emergency withdrawal and no guardian",
              }
            : withdrawal.guardian === undefined
              ? devnetAccount("guardian", GUARDIAN_INDEX)
              : {
                    role: "guardian",
                    address: withdrawal.guardian,
                    source: { kind: "config", key: "[withdrawal].guardian" },
                    // cartesi run funds devnet account 32 even when cartesi.toml names it
                    funded: funds(withdrawal.guardian, GUARDIAN_INDEX),
                },
        devnetAccount("sender", SENDER_INDEX),
        ...[BUNDLER_UTILITY_INDEX, ...BUNDLER_EXECUTOR_INDEXES].map((index) =>
            devnetAccount("bundler", index, { when: "--services bundler" }),
        ),
        {
            role: "paymaster",
            address: getDevnetAccount(PAYMASTER_INDEX).address,
            source: { kind: "sdk", index: PAYMASTER_INDEX },
            funded: false,
            when: "--services paymaster",
        },
        ...(prt?.nodes ?? []).map(
            (entry): CliAccount => ({
                role: `prt.${entry.label}`,
                ...(entry.address !== undefined && { address: entry.address }),
                source: entry.source,
                funded: entry.source.kind === "pool",
                when: "--prt",
                ...(entry.source.kind === "none" && {
                    note: "a crisium sentinel signs nothing",
                }),
            }),
        ),
    ];
    return { accounts, warnings: [...(prt?.warnings ?? []), ...warnings] };
};

/** The Source column of `cartesi accounts`: where an account comes from, never its key. */
export const describeSource = (account: CliAccount): string => {
    const { source } = account;
    switch (source.kind) {
        case "default":
            return `devnet account ${source.index}`;
        case "env":
            return source.index === undefined
                ? source.variables.join(", ")
                : `${source.variables.join(", ")} (account ${source.index})`;
        case "config":
            return `${source.key} in cartesi.toml`;
        case "sdk":
            return `devnet account ${source.index}, set by the SDK`;
        case "pool":
            return `devnet account ${source.index}, PRT pool`;
        case "devnet":
            return `devnet account ${source.index}, in cartesi.toml`;
        case "key-file":
            return `key in ${source.path}`;
        case "external":
            return "address in cartesi.toml";
        case "none":
            return account.note ?? "signs nothing";
    }
};
