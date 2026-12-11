import fs from "node:fs";
import { getCartesiEnvironmentVariables } from "../base.js";
import { getAccountsDrive } from "../config.js";
import { resolvePrtNodes } from "../prt.js";
import {
    type CliAccount,
    type CliAccountSource,
    resolveCliAccounts,
} from "../signers.js";
import { DEVNET_GUARDIAN } from "../withdrawal.js";
import { type ConfigOptions, resolveConfig } from "./types.js";

export type AccountsOptions = ConfigOptions & {
    /**
     * The CARTESI_ variables the rollups-node would get, such as CARTESI_AUTH_MNEMONIC.
     * @default the CARTESI_ variables of the current process
     */
    env?: Readonly<Record<string, string | undefined>>;
};

export type AccountsResult = {
    /** One per role and per account, in the order `cartesi accounts` lists them. */
    accounts: CliAccount[];

    /** What may go wrong with them, such as two roles on one account. */
    warnings: string[];
};

/**
 * List the accounts the CLI signs with or funds, with where each comes from: its default
 * devnet account, an environment variable or cartesi.toml. Needs no running environment.
 * @param options accounts options
 * @returns the accounts, and warnings about them
 */
export const accounts = (options: AccountsOptions = {}): AccountsResult => {
    const config = resolveConfig(options.config);
    const guardian = config.withdrawal?.guardian;
    const prt = config.prt
        ? resolvePrtNodes(config.prt, {
              guardian: guardian ?? DEVNET_GUARDIAN,
          })
        : undefined;
    return resolveCliAccounts({
        env: options.env ?? getCartesiEnvironmentVariables(),
        prt,
        // the emergency withdrawal, and its guardian, need an accounts drive
        ...(getAccountsDrive(config) !== undefined && {
            withdrawal: { ...(guardian !== undefined && { guardian }) },
        }),
        readFile: (path) => fs.readFileSync(path, "utf8"),
    });
};

export type { CliAccount, CliAccountSource };
