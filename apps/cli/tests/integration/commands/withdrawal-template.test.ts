import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { ResultPromise } from "execa";
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";
import { type Address, hexToBytes, parseEther } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import {
    erc20PortalAddress,
    testUsdcAbi,
    testUsdcAddress,
} from "../../../src/contracts";
import { TEST_SDK } from "../config";
import {
    type AnvilClient,
    buildApplication,
    createAnvilClient,
    devnetAccount,
    runCli,
    startApplication,
    stopApplication,
    TIMEOUT,
    usdcBalance,
} from "../devnet";

/**
 * Withdraws a balance the template's accounts drive holds from the start, as
 * a genesis allocation or a migration does, from an application foreclosed
 * before its first epoch was finalized. The Application checks the proofs
 * against its template hash then, so the CLI proves the template machine.
 */

const EPOCH_LENGTH = 720;

const fixture = path.join(__dirname, "fixtures", "accounts-withdrawal");
const projectName = `withdrawal-template-${process.pid}`;

const alice = devnetAccount(2);
const funder = devnetAccount(5);
const balance = 100n;

// the guardian comes from a mnemonic the node doesn't sign with
const guardianMnemonic =
    "legal winner thank year wave sausage worth useful legal winner thank yellow";
const guardian = mnemonicToAccount(guardianMnemonic).address;

/**
 * An accounts drive image with one account, in the layout of the fixture and
 * of the USD withdrawal output builder: the balance as 8 little-endian bytes,
 * 4 zero bytes, then the 20 bytes of the address.
 */
const accountsImage = (account: Address, amount: bigint) => {
    const image = Buffer.alloc(1024 * 1024);
    image.writeBigUInt64LE(amount, 0);
    Buffer.from(hexToBytes(account)).copy(image, 12);
    return image;
};

describe("withdrawal of a template balance", () => {
    let appDir: string;
    let cleanup: () => void;
    let run: ResultPromise | undefined;
    let application: Address;
    let anvil: AnvilClient;

    const cli = (args: string[], env?: Record<string, string>) =>
        runCli({ appDir, projectName }, args, env);

    beforeAll(async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "template-"));
        cleanup = () => fs.removeSync(dir);
        appDir = path.join(dir, "accounts-withdrawal");
        await fs.copy(fixture, appDir);
        await fs.writeFile(
            path.join(appDir, "accounts.raw"),
            accountsImage(alice, balance),
        );
        await fs.writeFile(
            path.join(appDir, "cartesi.toml"),
            `sdk = "${TEST_SDK}"

[machine.env]
TRUSTED_ERC20_PORTAL = "${erc20PortalAddress}"
TRUSTED_ERC20_TOKEN = "${testUsdcAddress}"
ACCOUNTS_LABEL = "accounts"

[nvrams.accounts]
filename = "./accounts.raw"
user = "dapp"
accounts_drive = true

[withdrawal]
guardian = "${guardian}"
`,
        );

        console.log(
            "! Building the application with a seeded accounts drive...",
        );
        const build = await buildApplication(appDir);
        expect(build.exitCode, build.all).toBe(0);
        console.log("✓ Built the application");

        ({ application, run } = await startApplication({
            appDir,
            epochLength: EPOCH_LENGTH,
            projectName,
        }));
        anvil = await createAnvilClient(projectName);
    }, TIMEOUT);

    afterAll(() => stopApplication({ cleanup, projectName, run }), TIMEOUT);

    it(
        "should fund the application with what its template holds",
        async () => {
            await anvil.impersonateAccount({ address: funder });
            for (const transaction of [
                () =>
                    anvil.writeContract({
                        abi: testUsdcAbi,
                        account: funder,
                        address: testUsdcAddress,
                        args: [balance],
                        functionName: "mint",
                    }),
                () =>
                    anvil.writeContract({
                        abi: testUsdcAbi,
                        account: funder,
                        address: testUsdcAddress,
                        args: [application, balance],
                        functionName: "transfer",
                    }),
            ]) {
                const receipt = await anvil.waitForTransactionReceipt({
                    hash: await transaction(),
                });
                expect(receipt.status).toBe("success");
            }
            expect(await usdcBalance(anvil, application)).toBe(balance);
        },
        TIMEOUT,
    );

    it(
        "should foreclose before the first epoch is finalized",
        async () => {
            await anvil.setBalance({
                address: guardian,
                value: parseEther("1"),
            });
            const foreclose = await cli(["foreclose", "--yes"], {
                CARTESI_AUTH_MNEMONIC: guardianMnemonic,
            });
            expect(foreclose.exitCode, foreclose.all).toBe(0);
        },
        TIMEOUT,
    );

    it(
        "should refuse an account the template doesn't hold",
        async () => {
            const withdraw = await cli([
                "withdraw",
                "--account",
                funder,
                "--yes",
            ]);
            expect(withdraw.exitCode).not.toBe(0);
            expect(withdraw.all).toContain(
                `Failed to generate the proofs of ${funder}`,
            );
        },
        TIMEOUT,
    );

    // it stopped with "No finalized epoch, there are no funds to withdraw"
    it(
        "should withdraw the balance from the template machine",
        async () => {
            expect(await usdcBalance(anvil, alice)).toBe(0n);
            const withdraw = await cli([
                "withdraw",
                "--account",
                alice,
                "--yes",
            ]);
            expect(withdraw.exitCode, withdraw.all).toBe(0);
            expect(withdraw.all).toContain(
                "Nothing is finalized yet, proving the template machine",
            );
            expect(await usdcBalance(anvil, alice)).toBe(balance);
            expect(await usdcBalance(anvil, application)).toBe(0n);
        },
        TIMEOUT,
    );
});
