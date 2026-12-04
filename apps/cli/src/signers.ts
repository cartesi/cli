import type { Address } from "viem";
import { getDevnetAccount } from "./devnet/accounts.js";
import {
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
];

/** The devnet accounts of the roles a run uses, which `cartesi run` funds. */
export const cliAccountsToFund = (run: RunRoles): Address[] =>
    CLI_ROLES.filter((role) => role.uses(run)).flatMap(({ indexes }) =>
        indexes.map((index) => getDevnetAccount(index).address),
    );
