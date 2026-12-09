import { describe, expect, it } from "bun:test";
import { mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { getDevnetAccount } from "../../src/devnet/accounts";
import { isCliPoolIndex } from "../../src/devnet/constants";
import type { ResolvedPrt } from "../../src/prt";
import {
    ACCOUNT_ROLES,
    CLI_ROLES,
    type CliAccount,
    cliAccountsToFund,
    describeSource,
    resolveAuthSigner,
    resolveCliAccounts,
} from "../../src/signers";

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

const ownMnemonic =
    "legal winner thank year wave sausage worth useful legal winner thank yellow";
const own = (index: number) =>
    mnemonicToAccount(ownMnemonic, { addressIndex: index }).address;
// devnet account 3's key, a well known anvil key
const key =
    "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6";
const noFiles = (path: string): string => {
    throw new Error(`unexpected read of ${path}`);
};

describe("resolveAuthSigner", () => {
    const resolve = (
        env: Record<string, string | undefined>,
        readFile = noFiles,
    ) =>
        resolveAuthSigner({
            cliIndex: 30,
            env,
            prefix: "CARTESI_AUTH_",
            readFile,
        });

    it("should be the CLI's devnet account with no variable set", () => {
        expect(resolve({})).toEqual({
            address: devnet(30),
            source: { kind: "default", index: 30 },
        });
    });

    it("should treat an empty variable as unset", () => {
        expect(resolve({ CARTESI_AUTH_MNEMONIC: "" }).source).toEqual({
            kind: "default",
            index: 30,
        });
    });

    it("should pick the node's index 0 in a mnemonic of your own", () => {
        expect(resolve({ CARTESI_AUTH_MNEMONIC: ownMnemonic })).toEqual({
            address: own(0),
            source: {
                kind: "env",
                variables: ["CARTESI_AUTH_MNEMONIC"],
                index: 0,
            },
        });
    });

    it("should pick the node's index 6 in a PRT mnemonic of your own", () => {
        const { address } = resolveAuthSigner({
            cliIndex: 31,
            env: { CARTESI_PRT_AUTH_MNEMONIC: ownMnemonic },
            prefix: "CARTESI_PRT_AUTH_",
            readFile: noFiles,
        });
        expect(address).toBe(own(6));
    });

    it("should pick another index of the devnet mnemonic", () => {
        expect(
            resolve({ CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX: "3" }).address,
        ).toBe(devnet(3));
    });

    it("should read a mnemonic file, trimmed, after an inline mnemonic", () => {
        const readFile = () => `${ownMnemonic}\n`;
        expect(
            resolve({ CARTESI_AUTH_MNEMONIC_FILE: "/m" }, readFile).address,
        ).toBe(own(0));
        expect(
            resolve(
                {
                    CARTESI_AUTH_MNEMONIC:
                        "test test test test test test test test test test test junk",
                    CARTESI_AUTH_MNEMONIC_FILE: "/m",
                },
                noFiles,
            ).address,
        ).toBe(devnet(0));
    });

    it("should sign with a private key only when the kind says so", () => {
        expect(resolve({ CARTESI_AUTH_PRIVATE_KEY: key }).address).toBe(
            devnet(30),
        );
        expect(
            resolve({
                CARTESI_AUTH_KIND: "private_key",
                CARTESI_AUTH_PRIVATE_KEY: key.slice(2),
            }),
        ).toEqual({
            address: privateKeyToAccount(key).address,
            source: {
                kind: "env",
                variables: ["CARTESI_AUTH_KIND", "CARTESI_AUTH_PRIVATE_KEY"],
            },
        });
    });

    it("should read a private key file", () => {
        expect(
            resolve(
                {
                    CARTESI_AUTH_KIND: "private_key",
                    CARTESI_AUTH_PRIVATE_KEY_FILE: "/k",
                },
                () => ` ${key}\n`,
            ).address,
        ).toBe(privateKeyToAccount(key).address);
    });

    it("should read the _file kinds as mnemonic and private_key", () => {
        expect(
            resolve({
                CARTESI_AUTH_KIND: "mnemonic_file",
                CARTESI_AUTH_MNEMONIC: ownMnemonic,
            }).address,
        ).toBe(own(0));
        expect(
            resolve(
                {
                    CARTESI_AUTH_KIND: "private_key_file",
                    CARTESI_AUTH_PRIVATE_KEY_FILE: "/k",
                },
                () => key,
            ).address,
        ).toBe(privateKeyToAccount(key).address);
    });

    it("should reject a kind other than mnemonic and private_key", () => {
        expect(() => resolve({ CARTESI_AUTH_KIND: "aws" })).toThrow(
            "CARTESI_AUTH_KIND=aws isn't supported here",
        );
    });

    it("should reject a private key kind without a key", () => {
        expect(() => resolve({ CARTESI_AUTH_KIND: "private_key" })).toThrow(
            "neither CARTESI_AUTH_PRIVATE_KEY nor CARTESI_AUTH_PRIVATE_KEY_FILE is set",
        );
    });

    it("should reject an index that isn't one", () => {
        for (const index of ["x", "-1", "0x10", "1e1", " 7 ", "1.5"]) {
            expect(() =>
                resolve({ CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX: index }),
            ).toThrow("isn't an account index");
        }
    });
});

describe("resolveCliAccounts", () => {
    const resolve = (
        options: Partial<Parameters<typeof resolveCliAccounts>[0]> = {},
    ) =>
        resolveCliAccounts({
            env: {},
            readFile: noFiles,
            withdrawal: {},
            ...options,
        });
    const row = (accounts: CliAccount[], role: string) =>
        accounts.find((account) => account.role === role);

    it("should list the CLI's devnet accounts by default, funded", () => {
        const { accounts, warnings } = resolve();
        expect(
            accounts.map(({ address, funded, role }) => [
                role,
                address,
                funded,
            ]),
        ).toEqual([
            ["node", devnet(30), true],
            ["node-prt", devnet(31), true],
            ["guardian", devnet(32), true],
            ["sender", devnet(40), true],
            ...[34, 35, 36, 37, 38, 39].map((index) => [
                "bundler",
                devnet(index),
                true,
            ]),
            ["paymaster", devnet(1), false],
        ]);
        expect(warnings).toEqual([]);
    });

    it("should fund the node's devnet account, whatever sets it", () => {
        const { accounts } = resolve({
            env: { CARTESI_AUTH_PRIVATE_KEY: key },
        });
        expect(row(accounts, "node")).toMatchObject({
            address: devnet(30),
            funded: true,
        });
    });

    it("should not fund the node's own signer", () => {
        const { accounts } = resolve({
            env: { CARTESI_AUTH_MNEMONIC: ownMnemonic },
        });
        expect(row(accounts, "node")).toMatchObject({
            address: own(0),
            funded: false,
        });
    });

    it("should take the guardian of cartesi.toml, unfunded", () => {
        const guardian = "0x1111111111111111111111111111111111111111";
        expect(
            row(resolve({ withdrawal: { guardian } }).accounts, "guardian"),
        ).toEqual({
            role: "guardian",
            address: guardian,
            source: { kind: "config", key: "[withdrawal].guardian" },
            funded: false,
        });
    });

    // cartesi run funds devnet account 32 when cartesi.toml names it too
    it("should fund the guardian cartesi.toml sets to devnet account 32", () => {
        expect(
            row(
                resolve({ withdrawal: { guardian: devnet(32) } }).accounts,
                "guardian",
            ),
        ).toMatchObject({
            source: { kind: "config", key: "[withdrawal].guardian" },
            funded: true,
        });
    });

    it("should have no guardian without an emergency withdrawal", () => {
        const guardian = row(
            resolve({ withdrawal: undefined }).accounts,
            "guardian",
        );
        expect(guardian?.address).toBeUndefined();
        expect(guardian?.note).toContain("no accounts drive");
    });

    it("should warn when the node and its PRT signer share an account", () => {
        expect(
            resolve({ env: { CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX: "30" } })
                .warnings,
        ).toEqual([
            `node and node-prt both sign with ${devnet(30)}, which the rollups-node refuses: give them different accounts`,
        ]);
    });

    describe("with [prt]", () => {
        const prt = (claim: boolean): ResolvedPrt => ({
            reference: { label: "ref", claim },
            nodes: [
                {
                    label: "first",
                    address: devnet(20),
                    type: "sling",
                    sentry: true,
                    sentryId: 1,
                    source: { kind: "pool", index: 20 },
                },
                {
                    label: "watch",
                    type: "crisium",
                    sentry: false,
                    source: { kind: "none" },
                },
            ],
            warnings: ["a warning"],
        });

        it("should list each entry, funding the pool's", () => {
            const { accounts, warnings } = resolve({ prt: prt(true) });
            expect(row(accounts, "prt.first")).toMatchObject({
                address: devnet(20),
                funded: true,
            });
            expect(row(accounts, "prt.watch")?.address).toBeUndefined();
            expect(warnings).toEqual(["a warning"]);
        });

        it("should give the node's PRT signer the reference entry's id", () => {
            expect(
                row(resolve({ prt: prt(true) }).accounts, "node-prt"),
            ).toMatchObject({ address: devnet(31), aliases: ["prt.ref"] });
        });

        it("should have no PRT signer for a reference that doesn't claim", () => {
            const nodePrt = row(
                resolve({ prt: prt(false) }).accounts,
                "node-prt",
            );
            expect(nodePrt?.address).toBeUndefined();
            expect(nodePrt?.note).toContain("claim = false");
        });
    });
});

describe("describeSource", () => {
    it("should never print a key or a mnemonic", () => {
        const { accounts } = resolveCliAccounts({
            env: {
                CARTESI_AUTH_MNEMONIC: ownMnemonic,
                CARTESI_PRT_AUTH_KIND: "private_key",
                CARTESI_PRT_AUTH_PRIVATE_KEY: key,
            },
            readFile: noFiles,
        });
        for (const account of accounts) {
            const text = describeSource(account);
            expect(text).not.toContain("legal");
            expect(text).not.toContain(key.slice(2));
        }
        expect(describeSource(accounts[0])).toBe(
            "CARTESI_AUTH_MNEMONIC (account 0)",
        );
        expect(describeSource(accounts[1])).toBe(
            "CARTESI_PRT_AUTH_KIND, CARTESI_PRT_AUTH_PRIVATE_KEY",
        );
    });
});

describe("ACCOUNT_ROLES", () => {
    it("should describe every role the CLI signs with", () => {
        const ids = ACCOUNT_ROLES.map(({ id }) => id);
        for (const { id } of CLI_ROLES) {
            expect(ids).toContain(id);
        }
        expect(ids).toEqual(
            expect.arrayContaining(["sender", "paymaster", "prt.<label>"]),
        );
    });
});
