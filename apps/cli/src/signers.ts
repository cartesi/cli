import type { Address } from "viem";
import { BUNDLER_FUNDER_SERVICE } from "./compose/bundler.js";
import { getDevnetAccount } from "./devnet/accounts.js";
import {
    BUNDLER_EXECUTOR_INDEXES,
    BUNDLER_UTILITY_INDEX,
    GUARDIAN_INDEX,
    NODE_PRT_SIGNER_INDEX,
    NODE_SIGNER_INDEX,
} from "./devnet/constants.js";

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
