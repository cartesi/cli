import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import getPort, { portNumbers } from "get-port";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    type Address,
    decodeFunctionData,
    numberToHex,
    zeroAddress,
    zeroHash,
} from "viem";
import {
    inputBoxAbi,
    etherPortalAddress,
    inputBoxAddress,
    inputsAbi,
    selfHostedApplicationFactoryAbi,
    selfHostedApplicationFactoryAddress,
    testFungibleTokenAddress,
} from "../../../src/contracts";
import {
    startEnvironment,
    stopEnvironment,
    waitHealthyEnvironment,
} from "../../../src/exec/rollups";
import { TEST_RUNTIME_VERSION } from "../config";
import { createAnvilClient, devnetAccount, runCli, waitFor } from "../devnet";

// The InputBox only takes inputs for an application contract, but the node
// doesn't need to run it: each case creates one with the factory, with no
// machine behind it, and reads the sender back from the input the InputBox
// recorded.
describe("send", () => {
    const projectName = `cli-send-${process.pid}`;
    let directory: string;
    let originalCwd: string;

    beforeAll(async () => {
        originalCwd = process.cwd();
        directory = fs.mkdtempSync(path.join(os.tmpdir(), "send-"));
        // compose files are written relative to the working directory
        process.chdir(directory);
        const port = await getPort({ port: portNumbers(16762, 16772) });
        await startEnvironment({
            blockTime: 1,
            defaultBlock: "latest",
            detach: true,
            dryRun: false,
            port,
            projectName,
            runtimeVersion: TEST_RUNTIME_VERSION,
            services: [],
            verbose: false,
        });
        await waitHealthyEnvironment({ port, projectName, services: [] });
    }, 300_000);

    afterAll(async () => {
        try {
            await stopEnvironment({ projectName });
        } finally {
            process.chdir(originalCwd);
            fs.rmSync(directory, { recursive: true, force: true });
        }
    });

    /** Creates an application contract the node doesn't know of. */
    const createApplication = async (salt: number) => {
        const anvil = await createAnvilClient(projectName);
        const owner = devnetAccount(3);
        const { request, result } = await anvil.simulateContract({
            abi: selfHostedApplicationFactoryAbi,
            account: owner,
            address: selfHostedApplicationFactoryAddress,
            args: [
                owner,
                720n,
                0n,
                zeroHash,
                inputBoxAddress,
                {
                    guardian: zeroAddress,
                    log2LeavesPerAccount: 0,
                    log2MaxNumOfAccounts: 0,
                    accountsDriveStartIndex: 0n,
                    withdrawalOutputBuilder: zeroAddress,
                },
                numberToHex(salt, { size: 32 }),
            ],
            functionName: "deployContracts",
        });
        const hash = await anvil.writeContract(request);
        await anvil.waitForTransactionReceipt({ hash });
        return result[0];
    };

    /** Sends an input with the CLI and returns its sender. */
    const sendInput = async (application: Address, args: string[] = []) => {
        const { all, exitCode } = await runCli(
            { appDir: directory, projectName },
            [
                "send",
                "--application",
                application,
                "--encoding",
                "string",
                ...args,
                "hello",
            ],
        );
        expect(exitCode, all).toBe(0);

        const anvil = await createAnvilClient(projectName);
        const events = await anvil.getContractEvents({
            abi: inputBoxAbi,
            address: inputBoxAddress,
            args: { appContract: application },
            eventName: "InputAdded",
            fromBlock: 0n,
        });
        expect(events).toHaveLength(1);
        const { args: input } = decodeFunctionData({
            abi: inputsAbi,
            data: events[0].args.input ?? "0x",
        });
        return input[2];
    };

    // the node signs its claims with account 0, so inputs must not come from it
    it("should send from devnet account 8 by default", async () => {
        const application = await createApplication(1);

        expect(await sendInput(application)).toBe(devnetAccount(8));
    });

    it("should send from the --from account", async () => {
        const application = await createApplication(2);

        expect(await sendInput(application, ["--from", devnetAccount(2)])).toBe(
            devnetAccount(2),
        );
    });

    /** Counts the inputs the InputBox recorded for an application. */
    const inputCount = async (application: Address) => {
        const anvil = await createAnvilClient(projectName);
        const events = await anvil.getContractEvents({
            abi: inputBoxAbi,
            address: inputBoxAddress,
            args: { appContract: application },
            eventName: "InputAdded",
            fromBlock: 0n,
        });
        return events.length;
    };

    // a malformed --application or --from is refused, never replaced by the
    // project's application or the default sender
    describe("a malformed address", () => {
        // the address with the case of its first letter flipped, which breaks its checksum
        const flipCase = (address: Address) => {
            const index = address.slice(2).search(/[a-fA-F]/) + 2;
            const letter = address[index];
            const flipped =
                letter === letter.toLowerCase()
                    ? letter.toUpperCase()
                    : letter.toLowerCase();
            return `${address.slice(0, index)}${flipped}${address.slice(index + 1)}`;
        };

        it("should refuse an --application with a wrong checksum", async () => {
            const application = await createApplication(3);
            const miscased = flipCase(application);
            const { all, exitCode } = await runCli(
                { appDir: directory, projectName },
                [
                    "send",
                    "--application",
                    miscased,
                    "--encoding",
                    "string",
                    "hello",
                ],
            );
            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                `argument '${miscased}' is invalid. Not a valid address`,
            );
            expect(await inputCount(application)).toBe(0);
        });

        // it prompted with the test token as the default, so Enter deposited
        // another asset than the one named
        it("should refuse a --token with a wrong checksum", async () => {
            const application = await createApplication(11);
            const miscased = flipCase(testFungibleTokenAddress);
            const { all, exitCode } = await runCli(
                { appDir: directory, projectName },
                [
                    "deposit",
                    "erc20",
                    "1",
                    "--token",
                    miscased,
                    "--application",
                    application,
                ],
            );
            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                `argument '${miscased}' is invalid. Not a valid address`,
            );
            expect(await inputCount(application)).toBe(0);
        });

        it("should refuse an empty --application", async () => {
            const { all, exitCode } = await runCli(
                { appDir: directory, projectName },
                ["send", "--application", "", "--encoding", "string", "hello"],
            );
            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "argument '' is invalid. Not a valid address",
            );
        });

        it("should refuse a --from that isn't an address", async () => {
            const application = await createApplication(4);
            const { all, exitCode } = await runCli(
                { appDir: directory, projectName },
                [
                    "deposit",
                    "ether",
                    "1",
                    "--from",
                    "bob",
                    "--application",
                    application,
                ],
            );
            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "argument 'bob' is invalid. Not a valid address",
            );
            expect(await inputCount(application)).toBe(0);
        });
    });

    // malformed input is refused, never sent as other bytes or assets
    describe("malformed input", () => {
        const cli = (args: string[]) =>
            runCli({ appDir: directory, projectName }, args);

        it("should refuse hex with an odd number of digits", async () => {
            const application = await createApplication(5);
            const { all, exitCode } = await cli([
                "send",
                "--application",
                application,
                "0x1",
            ]);
            expect(exitCode).not.toBe(0);
            expect(all).toContain("must have an even number of hex digits");
            expect(await inputCount(application)).toBe(0);
        });

        it("should refuse layer data that isn't hex", async () => {
            const application = await createApplication(6);
            const { all, exitCode } = await cli([
                "deposit",
                "ether",
                "1",
                "--exec-layer-data",
                "hello",
                "--application",
                application,
            ]);
            expect(exitCode).not.toBe(0);
            expect(all).toContain("argument 'hello' is invalid. Not valid hex");
            expect(await inputCount(application)).toBe(0);
        });

        it("should refuse a token ID list with an empty item", async () => {
            const application = await createApplication(7);
            const { all, exitCode } = await cli([
                "deposit",
                "erc1155-batch",
                "1,,2",
                "5,5,5",
                "--application",
                application,
            ]);
            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "value '1,,2' is invalid for argument 'token-ids'. Item 2 is empty.",
            );
            expect(await inputCount(application)).toBe(0);
        });
    });

    // a deposit or input that added nothing is an error, not a success
    describe("an input or deposit that does not land", () => {
        const cli = (args: string[]) =>
            runCli({ appDir: directory, projectName }, args);

        /**
         * Runs the CLI with mining paused, and once its transaction is in the
         * pool, after its simulation passed, replaces the code at `target`
         * with an INVALID opcode for the block that mines it, so it reverts.
         */
        const runReverted = async (args: string[], target: Address) => {
            const anvil = await createAnvilClient(projectName);
            const code = await anvil.getCode({ address: target });
            await anvil.setIntervalMining({ interval: 0 });
            await anvil.setAutomine(false);
            try {
                const run = cli(args);
                const ended = run.then(({ all }) => {
                    throw new Error(`The CLI ended before sending:\n${all}`);
                });
                ended.catch(() => {});
                await Promise.race([
                    waitFor(async () => {
                        const { pending } = await anvil.getTxpoolContent();
                        if (Object.keys(pending).length === 0) {
                            throw new Error("no pending transaction yet");
                        }
                    }),
                    ended,
                ]);
                await anvil.setCode({ address: target, bytecode: "0xfe" });
                await anvil.mine({ blocks: 1 });
                await anvil.setCode({
                    address: target,
                    bytecode: code ?? "0x",
                });
                return await run;
            } finally {
                await anvil.setCode({
                    address: target,
                    bytecode: code ?? "0x",
                });
                await anvil.setIntervalMining({ interval: 1 });
            }
        };

        it("should fail a send that reverted", async () => {
            const application = await createApplication(8);
            const { all, exitCode } = await runReverted(
                [
                    "send",
                    "--application",
                    application,
                    "--encoding",
                    "string",
                    "hello",
                ],
                inputBoxAddress,
            );
            expect(exitCode, all).not.toBe(0);
            expect(all).toMatch(/Transaction 0x[0-9a-f]{64} reverted/);
            expect(all).not.toContain("Input sent");
            expect(await inputCount(application)).toBe(0);
        });

        it("should fail a deposit that reverted", async () => {
            const application = await createApplication(9);
            const { all, exitCode } = await runReverted(
                ["deposit", "ether", "1", "--application", application],
                etherPortalAddress,
            );
            expect(exitCode, all).not.toBe(0);
            expect(all).toMatch(/Transaction 0x[0-9a-f]{64} reverted/);
            expect(all).not.toContain("Deposited");
            expect(await inputCount(application)).toBe(0);
        });

        // as on a chain an older CLI started, whose portals live elsewhere
        it("should refuse a deposit to a portal with no code", async () => {
            const application = await createApplication(10);
            const anvil = await createAnvilClient(projectName);
            const code = await anvil.getCode({ address: etherPortalAddress });
            await anvil.setCode({
                address: etherPortalAddress,
                bytecode: "0x",
            });
            try {
                const { all, exitCode } = await cli([
                    "deposit",
                    "ether",
                    "1",
                    "--application",
                    application,
                ]);
                expect(exitCode, all).not.toBe(0);
                expect(all).toContain(
                    `No EtherPortal at ${etherPortalAddress}`,
                );
                expect(
                    await anvil.getBalance({ address: etherPortalAddress }),
                ).toBe(0n);
            } finally {
                await anvil.setCode({
                    address: etherPortalAddress,
                    bytecode: code ?? "0x",
                });
            }
        });
    });
});
