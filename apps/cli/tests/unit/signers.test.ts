import { describe, expect, it } from "bun:test";
import { getDevnetAccount } from "../../src/devnet/accounts";
import { isCliPoolIndex } from "../../src/devnet/constants";
import { CLI_ROLES, cliAccountsToFund } from "../../src/signers";

const devnet = (index: number) => getDevnetAccount(index).address;
const run = { claim: true, defaultGuardian: true, prt: false, services: [] };

describe("CLI_ROLES", () => {
    // funding sets the balance, which would overwrite the developer's
    it("should give roles only accounts of the CLI pool", () => {
        for (const { indexes } of CLI_ROLES) {
            for (const index of indexes) {
                expect(isCliPoolIndex(index)).toBe(true);
            }
        }
    });

    it("should give no two roles the same account", () => {
        const indexes = CLI_ROLES.flatMap((role) => role.indexes);
        expect(new Set(indexes).size).toBe(indexes.length);
    });
});

describe("cliAccountsToFund", () => {
    it("should fund the node on every run", () => {
        expect(cliAccountsToFund({ ...run, defaultGuardian: false })).toEqual([
            devnet(30),
        ]);
    });

    it("should fund the node's PRT signer with --prt while the node claims", () => {
        expect(
            cliAccountsToFund({ ...run, defaultGuardian: false, prt: true }),
        ).toEqual([devnet(30), devnet(31)]);
        expect(
            cliAccountsToFund({
                ...run,
                claim: false,
                defaultGuardian: false,
                prt: true,
            }),
        ).toEqual([devnet(30)]);
    });

    it("should fund the guardian while it is the CLI's", () => {
        expect(cliAccountsToFund(run)).toEqual([devnet(30), devnet(32)]);
    });

    // the bundler's funder service funds them, since the bundler needs ETH to start
    it("should leave the bundler's accounts to its funder service", () => {
        expect(
            cliAccountsToFund({
                ...run,
                defaultGuardian: false,
                services: ["bundler"],
            }),
        ).toEqual([devnet(30)]);
    });
});
