import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import getPort, { portNumbers } from "get-port";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    type Address,
    decodeFunctionData,
    erc20Abi,
    erc721Abi,
    numberToHex,
    parseEther,
    zeroAddress,
    zeroHash,
} from "viem";
import {
    inputBoxAbi,
    inputBoxAddress,
    inputsAbi,
    selfHostedApplicationFactoryAbi,
    selfHostedApplicationFactoryAddress,
    testFungibleTokenAddress,
    testMultiTokenAbi,
    testMultiTokenAddress,
    testNonFungibleTokenAddress,
} from "../../../src/contracts";
import {
    startEnvironment,
    stopEnvironment,
    waitHealthyEnvironment,
} from "../../../src/exec/rollups";
import { TEST_RUNTIME_VERSION } from "../config";
import { createAnvilClient, devnetAccount, runCli } from "../devnet";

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

    // a CLI pool account, so inputs share no nonces with the developer's accounts 0 to 9
    it("should send from devnet account 40 by default", async () => {
        const application = await createApplication(1);

        expect(await sendInput(application)).toBe(devnetAccount(40));
    });

    it("should send from the --from account", async () => {
        const application = await createApplication(2);

        expect(await sendInput(application, ["--from", devnetAccount(2)])).toBe(
            devnetAccount(2),
        );
    });

    // devnet account 40 starts with no ETH and no test tokens: the CLI funds it and mints
    // what each deposit needs
    describe("deposit from devnet account 40", () => {
        const deposit = async (application: Address, args: string[]) => {
            const { all, exitCode } = await runCli(
                { appDir: directory, projectName },
                ["deposit", ...args, "--application", application],
            );
            expect(exitCode, all).toBe(0);
        };

        it("should deposit ether", async () => {
            const application = await createApplication(10);
            await deposit(application, ["ether", "1"]);

            const anvil = await createAnvilClient(projectName);
            expect(await anvil.getBalance({ address: application })).toBe(
                parseEther("1"),
            );
        });

        it("should mint and deposit the test ERC-20", async () => {
            const application = await createApplication(11);
            await deposit(application, [
                "erc20",
                "100",
                "--token",
                testFungibleTokenAddress,
            ]);

            const anvil = await createAnvilClient(projectName);
            expect(
                await anvil.readContract({
                    abi: erc20Abi,
                    address: testFungibleTokenAddress,
                    args: [application],
                    functionName: "balanceOf",
                }),
            ).toBe(parseEther("100"));
        });

        it("should mint and deposit the test ERC-721", async () => {
            const application = await createApplication(12);
            await deposit(application, [
                "erc721",
                "4242",
                "--token",
                testNonFungibleTokenAddress,
            ]);

            const anvil = await createAnvilClient(projectName);
            expect(
                await anvil.readContract({
                    abi: erc721Abi,
                    address: testNonFungibleTokenAddress,
                    args: [4242n],
                    functionName: "ownerOf",
                }),
            ).toBe(application);
        });

        it("should mint and deposit an ERC-1155 batch that repeats a token", async () => {
            const application = await createApplication(13);
            await deposit(application, [
                "erc1155-batch",
                "7,8,7",
                "2,1,3",
                "--token",
                testMultiTokenAddress,
            ]);

            const anvil = await createAnvilClient(projectName);
            const balance = (id: bigint) =>
                anvil.readContract({
                    abi: testMultiTokenAbi,
                    address: testMultiTokenAddress,
                    args: [application, id],
                    functionName: "balanceOf",
                });
            expect(await balance(7n)).toBe(5n);
            expect(await balance(8n)).toBe(1n);
        });
    });
});
