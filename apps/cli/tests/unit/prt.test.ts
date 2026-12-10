import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { InvalidPrtConfigError, type PrtNode } from "../../src/config";
import {
    checkPrtNodes,
    describePrtNode,
    describeReference,
    type PrtClient,
    readerModeChanged,
    readKeyFile,
    type ResolvedPrtNode,
    resolvePrtNodes,
    sentriesOf,
} from "../../src/prt";
import { getDevnetAccount } from "../../src/devnet/accounts";
import {
    DEVNET_FUNDING,
    PRT_POOL_SIZE,
    PRT_POOL_START,
} from "../../src/devnet/constants";
import { DEVNET_GUARDIAN } from "../../src/withdrawal";

const devnet = (index: number) => getDevnetAccount(index).address;
const external: Address = "0x4444444444444444444444444444444444444444";
// a sling node that holds a sentry slot
const sling = (node: Partial<PrtNode> = {}): PrtNode => ({
    type: "sling",
    sentry: true,
    ...node,
});
// a sling node with no slot
const validator = (node: Partial<PrtNode> = {}): PrtNode => ({
    type: "sling",
    sentry: false,
    ...node,
});
const appointed = (address: Address): PrtNode => ({ sentry: true, address });
// a crisium sentinel, which takes no account
const sentinel = (node: Partial<PrtNode> = {}): PrtNode => ({
    type: "crisium",
    sentry: false,
    mode: "sentinel",
    ...node,
});
// a crisium validator, honest by default
const crisium = (node: Partial<PrtNode> = {}): PrtNode => ({
    type: "crisium",
    sentry: false,
    mode: "validator",
    kind: "honest",
    ...node,
});
const reference = (claim: boolean): PrtNode => ({
    type: "reference",
    sentry: false,
    claim,
});
const resolve = (
    nodes: Record<string, PrtNode>,
    options?: { guardian?: Address },
) => resolvePrtNodes({ nodes }, options);

// key files of the developer's own, never devnet accounts
let dir: string;
const keyFile = (content: string, name = `${Math.random()}.key`) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, content);
    return file;
};
const ownKey = generatePrivateKey();
const ownAddress = privateKeyToAccount(ownKey).address;

beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "prt-"));
});

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("resolvePrtNodes", () => {
    it("should give bare entries the pool accounts in file order, with their keys", () => {
        const { nodes } = resolve({ a: sling(), b: sling(), c: sling() });

        expect(nodes.map(({ address }) => address)).toEqual([
            devnet(20),
            devnet(21),
            devnet(22),
        ]);
        expect(nodes.map(({ source }) => source)).toEqual([
            { kind: "pool", index: 20 },
            { kind: "pool", index: 21 },
            { kind: "pool", index: 22 },
        ]);
        expect(nodes.map(({ privateKey }) => privateKey)).toEqual([
            getDevnetAccount(20).privateKey,
            getDevnetAccount(21).privateKey,
            getDevnetAccount(22).privateKey,
        ]);
    });

    it("should start the pool after the accounts anvil funds", () => {
        expect(PRT_POOL_START).toBe(20);
        expect(PRT_POOL_SIZE).toBe(10);
    });

    // an entry that names a pool account keeps it, so the pool must not hand
    // the same account to a bare entry, wherever the two are
    it("should skip a pool account another entry names", () => {
        const { nodes } = resolve({
            a: sling(),
            b: sling({ address: devnet(21) }),
            c: sling(),
        });

        expect(nodes.map(({ address }) => address)).toEqual([
            devnet(20),
            devnet(21),
            devnet(22),
        ]);
    });

    it("should skip a pool account named later in the config", () => {
        const { nodes } = resolve({ a: sling(), b: appointed(devnet(20)) });

        expect(nodes.map(({ address }) => address)).toEqual([
            devnet(21),
            devnet(20),
        ]);
    });

    it("should fail naming the entry when the pool runs out", () => {
        const nodes = Object.fromEntries(
            Array.from({ length: PRT_POOL_SIZE + 1 }, (_, i) => [
                `n${i + 1}`,
                sling(),
            ]),
        );

        expect(() => resolve(nodes)).toThrowError(
            new InvalidPrtConfigError(
                "needs an address: the PRT pool, devnet accounts 20 to 29, is used up",
                "[prt.nodes.n11]",
            ),
        );
    });

    it("should keep explicit addresses and tell devnet accounts from others", () => {
        const { nodes } = resolve({
            a: sling({ address: devnet(2) }),
            b: appointed(devnet(25)),
            c: appointed(external),
        });

        expect(
            nodes.map(({ address, privateKey, source }) => [
                address,
                source,
                privateKey,
            ]),
        ).toEqual([
            [
                devnet(2),
                { kind: "devnet", index: 2 },
                getDevnetAccount(2).privateKey,
            ],
            [devnet(25), { kind: "pool", index: 25 }, undefined],
            [external, { kind: "external" }, undefined],
        ]);
    });

    // the CLI can run a node only with a key it has
    it("should fail for a type on an address the CLI has no key for", () => {
        expect(() => resolve({ a: sling({ address: external }) })).toThrowError(
            new InvalidPrtConfigError(
                `the CLI has no key for ${external}: set private_key_file to run the node with it, or drop the type to appoint it only`,
                "[prt.nodes.a]",
            ),
        );
    });

    // the ID on the consensus is the position among the sentries
    it("should number the sentries in file order, labelled by their keys", () => {
        const { nodes } = resolve({
            first: sling(),
            theirs: appointed(external),
            last: sling(),
        });

        expect(nodes.map(({ label, sentryId }) => [label, sentryId])).toEqual([
            ["first", 1],
            ["theirs", 2],
            ["last", 3],
        ]);
        expect<ResolvedPrtNode[]>(
            sentriesOf({ reference: { claim: true }, nodes, warnings: [] }),
        ).toEqual(nodes);
    });

    it("should carry the type, the sentry flag and the manager", () => {
        const resolved = resolvePrtNodes({
            sentryManager: devnet(5),
            nodes: { a: sling(), b: appointed(external) },
        });

        expect(resolved.sentryManager).toBe(devnet(5));
        expect(
            resolved.nodes.map(({ sentry, type }) => [sentry, type]),
        ).toEqual([
            [true, "sling"],
            [true, undefined],
        ]);
        expect(resolved.warnings).toEqual([]);
    });

    it("should warn about a manager with no sentries to rotate", () => {
        const { warnings } = resolvePrtNodes({
            sentryManager: devnet(5),
            nodes: {},
        });

        expect(warnings).toEqual([
            "[prt].sentry_manager is set but no [prt.nodes] entry is a sentry, so the manager has no sentries to rotate",
        ]);
    });

    describe("with a key file", () => {
        it("should take the address from the key, without one in the entry", () => {
            const file = keyFile(ownKey);
            const { nodes } = resolve({
                mine: sling({ privateKeyFile: file }),
            });

            expect(nodes[0]).toEqual({
                label: "mine",
                address: ownAddress,
                type: "sling",
                sentry: true,
                sentryId: 1,
                source: { kind: "key-file", path: file },
            });
            // the key stays in the file: the init service copies it
            expect(nodes[0].privateKey).toBeUndefined();
        });

        it("should accept an address that matches the key", () => {
            const { nodes } = resolve({
                mine: sling({
                    address: ownAddress,
                    privateKeyFile: keyFile(ownKey),
                }),
            });

            expect(nodes[0].address).toBe(ownAddress);
        });

        it("should fail for an address the key doesn't match, naming both", () => {
            const file = keyFile(ownKey);

            expect(() =>
                resolve({
                    mine: sling({ address: external, privateKeyFile: file }),
                }),
            ).toThrowError(
                new InvalidPrtConfigError(
                    `private_key_file "${file}" is the key of ${ownAddress}, not ${external}`,
                    "[prt.nodes.mine]",
                ),
            );
        });

        // the devnet keys are public and derived by the CLI itself
        it("should fail for the key of a devnet account", () => {
            const file = keyFile(getDevnetAccount(3).privateKey);

            expect(() =>
                resolve({ mine: sling({ privateKeyFile: file }) }),
            ).toThrowError(
                new InvalidPrtConfigError(
                    `private_key_file "${file}" holds the key of devnet account 3, which the CLI derives itself. Drop the file, or set the address instead`,
                    "[prt.nodes.mine]",
                ),
            );
        });

        // setting the address instead would hit the CLI pool's own rejection
        it("should fail for the key of a devnet account of the CLI pool", () => {
            const file = keyFile(getDevnetAccount(35).privateKey);

            expect(() =>
                resolve({ mine: sling({ privateKeyFile: file }) }),
            ).toThrowError(
                new InvalidPrtConfigError(
                    `private_key_file "${file}" holds the key of devnet account 35, which the CLI keeps for its own signers (devnet accounts 30 to 49). Use another key`,
                    "[prt.nodes.mine]",
                ),
            );
        });

        // a key file's address is known only after reading it
        it("should fail when a key file repeats the address of another entry", () => {
            expect(() =>
                resolve({
                    theirs: appointed(ownAddress),
                    mine: sling({ privateKeyFile: keyFile(ownKey) }),
                }),
            ).toThrowError(
                new InvalidPrtConfigError(
                    `address ${ownAddress} is also the address of [prt.nodes.theirs]`,
                    "[prt.nodes.mine]",
                ),
            );
        });

        it("should skip a pool account only when an entry names it", () => {
            const { nodes } = resolve({
                mine: sling({ privateKeyFile: keyFile(ownKey) }),
                a: sling(),
            });

            expect(nodes.map(({ address }) => address)).toEqual([
                ownAddress,
                devnet(20),
            ]);
        });
    });

    // a node the CLI runs sends transactions of its own
    describe("on an account the node or the CLI sends from", () => {
        it.each([30, 31, 40, 49])(
            "should fail for devnet account %i, of the CLI pool",
            (index) => {
                expect(() =>
                    resolve({ a: sling({ address: devnet(index) }) }),
                ).toThrowError(
                    new InvalidPrtConfigError(
                        `devnet account ${index} is kept for the CLI's own signers (devnet accounts 30 to 49), so it can't run [prt.nodes.a]`,
                        "[prt.nodes.a]",
                    ),
                );
            },
        );

        // the node no longer signs with the accounts anvil funds
        it.each([0, 6])("should run on devnet account %i", (index) => {
            expect(
                resolve({ a: sling({ address: devnet(index) }) }).nodes[0]
                    .address,
            ).toBe(devnet(index));
        });

        it("should appoint an account of the CLI pool it doesn't run", () => {
            expect(resolve({ a: appointed(devnet(30)) }).nodes[0].address).toBe(
                devnet(30),
            );
        });

        // send and deposit default to devnet account 40, which no node can run
        it("should not warn for devnet account 8, which the CLI no longer sends from", () => {
            const { warnings } = resolve({ a: sling({ address: devnet(8) }) });

            expect(warnings).toEqual([]);
        });

        it("should warn for the guardian, devnet or not", () => {
            expect(
                resolve(
                    { a: sling({ address: devnet(3) }) },
                    { guardian: devnet(3) },
                ).warnings,
            ).toEqual([
                "[prt.nodes.a] is the guardian of the application, so its transactions may collide with an emergency withdrawal",
            ]);
            expect(
                resolve(
                    { a: sling({ privateKeyFile: keyFile(ownKey) }) },
                    { guardian: ownAddress },
                ).warnings,
            ).toEqual([
                "[prt.nodes.a] is the guardian of the application, so its transactions may collide with an emergency withdrawal",
            ]);
        });

        // the default guardian is an account of the CLI pool
        it("should reject the default guardian's account", () => {
            expect(() =>
                resolve(
                    { a: sling({ address: DEVNET_GUARDIAN }) },
                    { guardian: DEVNET_GUARDIAN },
                ),
            ).toThrowError(
                "devnet account 32 is kept for the CLI's own signers (devnet accounts 30 to 49), so it can't run [prt.nodes.a]",
            );
        });

        it("should accept an appointed-only entry on any account", () => {
            const { warnings } = resolve(
                { a: appointed(devnet(0)), b: appointed(devnet(1)) },
                { guardian: devnet(1) },
            );

            expect(warnings).toEqual([]);
        });
    });
});

// the rollups-node's own entry: implied when omitted, and the one place that says whether
// the node claims
describe("with a reference entry", () => {
    it("should imply a claiming reference node when the config has none", () => {
        const resolved = resolve({ a: sling() });

        expect(resolved.reference).toEqual({ claim: true });
        expect(resolved.nodes.map(({ label }) => label)).toEqual(["a"]);
    });

    it("should keep the reference entry out of the nodes and the pool", () => {
        const resolved = resolve({
            reference: reference(false),
            a: sling(),
            blue: validator(),
        });

        expect(resolved.reference).toEqual({
            label: "reference",
            claim: false,
        });
        expect(
            resolved.nodes.map(({ label, address, sentryId }) => [
                label,
                address,
                sentryId,
            ]),
        ).toEqual([
            ["a", devnet(20), 1],
            ["blue", devnet(21), undefined],
        ]);
    });

    // every sling node claims; the flag only appoints
    it("should number sentries only, and leave validators out of the deploy", () => {
        const resolved = resolve({ blue: validator(), a: sling(), b: sling() });

        expect(resolved.nodes.map(({ sentryId }) => sentryId)).toEqual([
            undefined,
            1,
            2,
        ]);
        expect(sentriesOf(resolved).map(({ label }) => label)).toEqual([
            "a",
            "b",
        ]);
    });

    // the CLI keeps its pool whatever the reference node does
    it("should keep the CLI pool when the reference node reads", () => {
        expect(() =>
            resolve({
                reference: reference(false),
                blue: validator({ address: devnet(31) }),
            }),
        ).toThrowError(
            "devnet account 31 is kept for the CLI's own signers (devnet accounts 30 to 49), so it can't run [prt.nodes.blue]",
        );
    });

    it("should fund a validator with the pool", async () => {
        const calls: { address: Address; value: bigint }[] = [];
        const client: PrtClient = {
            getBalance: async () => 1n,
            setBalance: async ({ address, value }) => {
                calls.push({ address, value });
            },
        };

        await checkPrtNodes(client, resolve({ blue: validator() }), {
            fork: false,
        });

        expect(calls).toEqual([{ address: devnet(20), value: DEVNET_FUNDING }]);
    });

    it("should describe a validator without a sentry ID", () => {
        expect(describePrtNode(resolve({ blue: validator() }).nodes[0])).toBe(
            `validator blue ${devnet(20)} (devnet account 20, funded by the CLI)`,
        );
    });

    it("should describe the reference node by its claim setting", () => {
        expect(describeReference(resolve({ a: sling() }))).toBe(
            "rollups-node claims",
        );
        expect(
            describeReference(resolve({ reference: reference(false) })),
        ).toBe("rollups-node reads (claim = false, no PRT signer)");
    });

    // PRT is permissionless, so a claimer may run outside the CLI
    it("should warn when nothing the CLI runs claims", () => {
        expect(
            resolve({
                reference: reference(false),
                theirs: appointed(external),
            }).warnings,
        ).toEqual([
            "nothing the CLI runs claims: [prt.nodes.reference] has claim = false and no entry is a sling node or a crisium validator, so a claimer must run elsewhere",
        ]);
        expect(
            resolve({ reference: reference(false), blue: validator() })
                .warnings,
        ).toEqual([]);
    });

    // a sling sentry votes for its own claim
    it("should warn when the only sentries are slings and the node reads", () => {
        const warning =
            "every sentry is a sling node the CLI runs and the rollups-node reads, so a claim is accepted as soon as its own authors vote for it";

        expect(
            resolve({ reference: reference(false), a: sling() }).warnings,
        ).toEqual([warning]);
        expect(
            resolve({
                reference: reference(false),
                a: sling(),
                theirs: appointed(external),
            }).warnings,
        ).toEqual([]);
        expect(resolve({ a: sling() }).warnings).toEqual([]);
    });

    // the node's mode is saved in its database at the first start
    describe("readerModeChanged", () => {
        const nodeClaims = resolve({ a: sling() });
        const nodeReads = resolve({ reference: reference(false), a: sling() });

        it("should accept the same mode, whatever the other entries do", () => {
            expect(readerModeChanged(undefined, undefined)).toBeUndefined();
            expect(readerModeChanged(nodeClaims, nodeClaims)).toBeUndefined();
            expect(readerModeChanged(nodeReads, nodeReads)).toBeUndefined();
            expect(
                readerModeChanged(
                    nodeClaims,
                    resolve({ reference: reference(true), b: validator() }),
                ),
            ).toBeUndefined();
            expect(
                readerModeChanged(
                    nodeReads,
                    resolve({ reference: reference(false), red: validator() }),
                ),
            ).toBeUndefined();
        });

        it("should warn when the reference node switches to reading", () => {
            expect(readerModeChanged(nodeClaims, nodeReads)).toBe(
                "the rollups-node's claim setting changed to claim = false in cartesi.toml. Restart cartesi run to apply it. This rebuild keeps the [prt] setup it started with.",
            );
            expect(readerModeChanged(undefined, nodeReads)).toBe(
                "the rollups-node's claim setting changed to claim = false in cartesi.toml. Restart cartesi run to apply it. This rebuild keeps the [prt] setup it started with.",
            );
        });

        it("should warn when the reference node switches back to claiming", () => {
            expect(readerModeChanged(nodeReads, nodeClaims)).toBe(
                "the rollups-node's claim setting changed to claim = true in cartesi.toml. Restart cartesi run to apply it. This rebuild keeps the [prt] setup it started with.",
            );
        });
    });
});

describe("readKeyFile", () => {
    const bare = ownKey.slice(2);

    it.each([
        ["with 0x", ownKey],
        ["without 0x", bare],
        ["with a trailing newline", `${ownKey}\n`],
        ["with surrounding whitespace", `  ${bare}\t\n`],
        ["with more lines after the key", `${ownKey}\nsecond line\n`],
    ])("should read a key %s", (_, content) => {
        expect(readKeyFile(keyFile(content), "[prt.nodes.mine]")).toBe(ownKey);
    });

    it.each([
        [
            "a mnemonic",
            "test test test test test test test test test test test junk",
        ],
        ["a short key", "0x1234"],
        ["an empty file", ""],
        ["a key on the second line", `\n${ownKey}`],
    ])("should reject %s without printing it", (_, content) => {
        const file = keyFile(content);

        expect(() => readKeyFile(file, "[prt.nodes.mine]")).toThrowError(
            new InvalidPrtConfigError(
                `the first line of private_key_file "${file}" must be a hex private key, 64 hex digits with or without 0x`,
                "[prt.nodes.mine]",
            ),
        );
    });

    it("should fail for a file that can't be read", () => {
        const file = path.join(dir, "missing.key");

        expect(() => readKeyFile(file, "[prt.nodes.mine]")).toThrowError(
            new InvalidPrtConfigError(
                `private_key_file "${file}" can't be read`,
                "[prt.nodes.mine]",
            ),
        );
    });
});

describe("checkPrtNodes", () => {
    const devnetRun = { fork: false };
    const forkRun = { fork: true };
    const fakeClient = (balances: Record<string, bigint> = {}) => {
        const calls: { method: string; address: Address; value?: bigint }[] =
            [];
        const client: PrtClient = {
            getBalance: async ({ address }) => {
                calls.push({ method: "getBalance", address });
                return balances[address] ?? 0n;
            },
            setBalance: async ({ address, value }) => {
                calls.push({ method: "setBalance", address, value });
            },
        };
        return { calls, client };
    };

    it("should fund the pool accounts only, with what anvil gives its accounts", async () => {
        const { calls, client } = fakeClient({ [devnet(2)]: 1n });
        const prt = resolve({
            a: sling(),
            b: sling({ address: devnet(2) }),
            c: appointed(external),
        });

        await checkPrtNodes(client, prt, devnetRun);

        expect(DEVNET_FUNDING).toBe(10_000n * 10n ** 18n);
        expect(calls).toEqual([
            { method: "getBalance", address: devnet(2) },
            {
                method: "setBalance",
                address: devnet(20),
                value: DEVNET_FUNDING,
            },
        ]);
    });

    it("should give a node of the developer's own with no ETH what anvil gives its accounts, on a plain devnet", async () => {
        const { calls, client } = fakeClient({ [devnet(2)]: 1n });
        const prt = resolve({
            a: sling(),
            b: sling({ address: devnet(2) }),
            c: sling({ address: devnet(12) }),
            mine: sling({ privateKeyFile: keyFile(ownKey) }),
        });

        await checkPrtNodes(client, prt, devnetRun);

        // devnet account 2 has ETH of its own, which stays as it is
        expect(calls.filter(({ method }) => method === "setBalance")).toEqual(
            [devnet(20), devnet(12), ownAddress].map((address) => ({
                method: "setBalance",
                address,
                value: DEVNET_FUNDING,
            })),
        );
    });

    it("should fail on a fork before funding the pool when a node of the developer's own has no ETH", async () => {
        const { calls, client } = fakeClient();
        const prt = resolve({
            a: sling(),
            mine: sling({ privateKeyFile: keyFile(ownKey) }),
        });

        await expect(checkPrtNodes(client, prt, forkRun)).rejects.toThrowError(
            `sentry mine ${ownAddress} has no ETH on the forked chain. Fund it there before cartesi run`,
        );
        expect(calls).toEqual([{ method: "getBalance", address: ownAddress }]);
    });

    it("should leave a node of the developer's own with ETH as it is on a fork", async () => {
        const { calls, client } = fakeClient({ [ownAddress]: 1n });
        const prt = resolve({
            mine: sling({ privateKeyFile: keyFile(ownKey) }),
        });

        await checkPrtNodes(client, prt, forkRun);

        expect(calls).toEqual([{ method: "getBalance", address: ownAddress }]);
    });

    it("should do nothing without nodes to run", async () => {
        const { calls, client } = fakeClient();

        await checkPrtNodes(
            client,
            resolve({ a: appointed(external) }),
            devnetRun,
        );

        expect(calls).toEqual([]);
    });
});

describe("describePrtNode", () => {
    const describe_ = (nodes: Record<string, PrtNode>, index = 0) =>
        describePrtNode(resolve(nodes).nodes[index]);

    it("should name a pool account as funded by the CLI", () => {
        expect(describe_({ a: sling() })).toBe(
            `sentry 1 a ${devnet(20)} (devnet account 20, funded by the CLI)`,
        );
    });

    it("should name another devnet account", () => {
        expect(describe_({ two: sling({ address: devnet(2) }) })).toBe(
            `sentry 1 two ${devnet(2)} (devnet account 2)`,
        );
    });

    it("should name the key file of the developer's own node", () => {
        const file = keyFile(ownKey, "sentry.key");

        expect(describe_({ mine: sling({ privateKeyFile: file }) })).toBe(
            `sentry 1 mine ${ownAddress} (key in ${file})`,
        );
    });

    it("should tell a sentry that is appointed only", () => {
        expect(describe_({ a: sling(), theirs: appointed(external) }, 1)).toBe(
            `sentry 2 theirs ${external} (appointed only)`,
        );
    });

    // what the CLI does comes first: a devnet address alone would read as
    // an entry the CLI runs
    it("should tell an appointed-only sentry on a devnet account", () => {
        expect(describe_({ theirs: appointed(devnet(3)) })).toBe(
            `sentry 1 theirs ${devnet(3)} (appointed only, devnet account 3)`,
        );
    });
});

describe("with a crisium entry", () => {
    it("should give a sentinel no account, and no pool slot", () => {
        const { nodes } = resolve({ watch: sentinel(), a: sling() });

        expect(nodes[0]).toEqual({
            label: "watch",
            type: "crisium",
            sentry: false,
            source: { kind: "none" },
            crisium: { mode: "sentinel" },
        });
        expect(nodes[1]?.address).toBe(devnet(20));
    });

    // the parser always sets the mode; a config built in code may leave it out
    it("should treat a crisium entry without a mode as a sentinel", () => {
        const [watch, a] = resolve({
            watch: { type: "crisium", sentry: false },
            a: sling(),
        }).nodes;

        expect(watch).toMatchObject({
            source: { kind: "none" },
            crisium: { mode: "sentinel" },
        });
        expect(watch?.address).toBeUndefined();
        expect(a?.address).toBe(devnet(20));
    });

    it("should give a validator a pool account and its key, like a sling node", () => {
        const [red] = resolve({ red: crisium() }).nodes;

        expect(red).toEqual({
            label: "red",
            type: "crisium",
            sentry: false,
            address: devnet(20),
            source: { kind: "pool", index: 20 },
            privateKey: getDevnetAccount(20).privateKey,
            crisium: { mode: "validator", kind: "honest" },
        });
    });

    it("should carry the player's settings", () => {
        const [troll] = resolve({
            troll: crisium({
                kind: "vandal",
                inputPolicy: "safe",
                disputePolicy: 3,
            }),
        }).nodes;

        expect(troll?.crisium).toEqual({
            mode: "validator",
            kind: "vandal",
            inputPolicy: "safe",
            disputePolicy: 3,
        });
    });

    it("should carry the anomaly handler of a sentinel and a validator", () => {
        const handler = keyFile("return function() end", "alerts.lua");
        const { nodes } = resolve({
            watch: sentinel({ anomalyHandler: handler }),
            red: crisium({ anomalyHandler: handler }),
        });

        expect(nodes[0]?.crisium).toEqual({
            mode: "sentinel",
            anomalyHandler: handler,
        });
        expect(nodes[1]?.crisium).toEqual({
            mode: "validator",
            kind: "honest",
            anomalyHandler: handler,
        });
    });

    it("should fail for an anomaly handler that can't be read", () => {
        const missing = path.join(dir, "missing.lua");
        const directory = path.join(dir, "folder.lua");
        fs.mkdirSync(directory);

        for (const file of [missing, directory]) {
            expect(() =>
                resolve({ watch: sentinel({ anomalyHandler: file }) }),
            ).toThrowError(
                new InvalidPrtConfigError(
                    `anomaly_handler "${file}" can't be read`,
                    "[prt.nodes.watch]",
                ),
            );
        }
    });

    it("should take a validator's key file or devnet address as a sling's", () => {
        const { nodes } = resolve({
            own: crisium({ privateKeyFile: keyFile(ownKey) }),
            two: crisium({ address: devnet(2) }),
        });

        expect(nodes[0]).toMatchObject({
            address: ownAddress,
            source: { kind: "key-file" },
        });
        expect(nodes[0]?.privateKey).toBeUndefined();
        expect(nodes[1]).toMatchObject({
            address: devnet(2),
            source: { kind: "devnet", index: 2 },
            privateKey: getDevnetAccount(2).privateKey,
        });
    });

    it("should fail for a validator on an address the CLI has no key for", () => {
        expect(() =>
            resolve({ x: crisium({ address: external }) }),
        ).toThrowError(
            new InvalidPrtConfigError(
                `the CLI has no key for ${external}: set private_key_file to run the node with it, or drop the type to appoint it only`,
                "[prt.nodes.x]",
            ),
        );
    });

    it("should fail when a validator repeats another entry's address", () => {
        expect(() =>
            resolve({
                a: crisium({ address: devnet(21) }),
                b: sling({ address: devnet(21) }),
            }),
        ).toThrowError(
            new InvalidPrtConfigError(
                `address ${devnet(21)} is also the address of [prt.nodes.a]`,
                "[prt.nodes.b]",
            ),
        );
    });

    it("should fund a validator and skip a sentinel", async () => {
        const calls: { method: string; address: Address }[] = [];
        const client: PrtClient = {
            getBalance: async ({ address }) => {
                calls.push({ method: "getBalance", address });
                return 1n;
            },
            setBalance: async ({ address }) => {
                calls.push({ method: "setBalance", address });
            },
        };

        await checkPrtNodes(
            client,
            resolve({ watch: sentinel(), red: crisium() }),
            { fork: false },
        );

        expect(calls).toEqual([{ method: "setBalance", address: devnet(20) }]);
    });

    it("should count a validator as a claimer, not a sentinel", () => {
        expect(
            resolve({ reference: reference(false), red: crisium() }).warnings,
        ).toEqual([]);
        expect(
            resolve({ reference: reference(false), watch: sentinel() })
                .warnings,
        ).toEqual([
            "nothing the CLI runs claims: [prt.nodes.reference] has claim = false and no entry is a sling node or a crisium validator, so a claimer must run elsewhere",
        ]);
    });

    it("should leave crisium nodes out of the sentries", () => {
        const prt = resolve({ a: sling(), watch: sentinel(), red: crisium() });

        expect(sentriesOf(prt).map(({ label }) => label)).toEqual(["a"]);
    });

    it("should describe a sentinel, and a validator by its kind", () => {
        const describe_ = (nodes: Record<string, PrtNode>, index = 0) =>
            describePrtNode(resolve(nodes).nodes[index]);
        const file = keyFile(ownKey, "red.key");

        expect(describe_({ watch: sentinel() })).toBe(
            "sentinel watch (crisium, signs nothing)",
        );
        expect(describe_({ red: crisium() })).toBe(
            `validator red ${devnet(20)} (crisium honest, devnet account 20, funded by the CLI)`,
        );
        expect(
            describe_({
                red: crisium({ kind: "vandal", privateKeyFile: file }),
            }),
        ).toBe(`validator red ${ownAddress} (crisium vandal, key in ${file})`);
    });

    it("should name the anomaly handler of a node", () => {
        const handler = keyFile("return function() end", "alerts.lua");
        const describe_ = (nodes: Record<string, PrtNode>) =>
            describePrtNode(resolve(nodes).nodes[0]);

        expect(
            describe_({ watch: sentinel({ anomalyHandler: handler }) }),
        ).toBe(
            `sentinel watch (crisium, signs nothing, anomalies to ${handler})`,
        );
        expect(describe_({ red: crisium({ anomalyHandler: handler }) })).toBe(
            `validator red ${devnet(20)} (crisium honest, devnet account 20, funded by the CLI, anomalies to ${handler})`,
        );
    });
});
