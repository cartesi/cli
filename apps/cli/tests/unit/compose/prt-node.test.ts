import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Address } from "viem";
import { generatePrivateKey } from "viem/accounts";
import buildPrtNodes, {
    isPrtNodeService,
    prtNodeServiceName,
} from "../../../src/compose/prt-node";
import { resolvePrtNodes } from "../../../src/prt";
import type { ComposeFile } from "../../../src/types/compose";
import { getDevnetAccount } from "../../../src/devnet/accounts";

/**
 * The compose services of the PRT nodes the CLI runs: a sling node per
 * `type = "sling"` entry, with its key in the environment for a devnet
 * account, or copied by an init service for a key file.
 */
describe("Compose PRT node services", () => {
    const application: Address = "0x1111111111111111111111111111111111111111";
    const ownKey = generatePrivateKey();
    let keyFile: string;

    beforeAll(() => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prt-node-"));
        keyFile = path.join(dir, "sentry.key");
        fs.writeFileSync(keyFile, ownKey);
    });

    afterAll(() => fs.rmSync(path.dirname(keyFile), { recursive: true }));

    const compose = (blockTime = 2) =>
        buildPrtNodes({
            application,
            blockTime,
            imageTag: "devel",
            nodes: resolvePrtNodes({
                nodes: {
                    first: { type: "sling", sentry: true },
                    mine: {
                        type: "sling",
                        sentry: true,
                        privateKeyFile: keyFile,
                    },
                    theirs: {
                        sentry: true,
                        address: "0x5555555555555555555555555555555555555555",
                    },
                },
            }).nodes,
        });

    it("should name the services after the labels", () => {
        expect(prtNodeServiceName("mine")).toBe("prt-node-mine");
    });

    it("should compose one file per node the CLI runs, none for an appointed one", () => {
        const files = compose();

        expect(files.map((file) => Object.keys(file.services ?? {}))).toEqual([
            ["prt-node-first"],
            ["prt-node-mine", "secret-init-prt-node-mine"],
        ]);
    });

    it("should run a sling node on the pool account's key, polling every block", () => {
        const [file] = compose(2);
        const service = file.services?.["prt-node-first"];

        expect(service?.image).toBe("cartesi/rollups-runtime:devel");
        expect(service?.command).toEqual(["cartesi-sling-node", "pk"]);
        expect(service?.depends_on).toEqual({
            anvil: { condition: "service_healthy" },
        });
        expect(service?.environment).toEqual({
            CARTESI_SLING_APP_ADDRESS: application,
            CARTESI_SLING_AUTH_PRIVATE_KEY: getDevnetAccount(20).privateKey,
            CARTESI_SLING_BLOCKCHAIN_HTTP_ENDPOINT: "http://anvil:8545",
            CARTESI_SLING_BLOCKCHAIN_ID: "31337",
            CARTESI_SLING_DATA_DIR: "/var/lib/cartesi-rollups-node/snapshots",
            CARTESI_SLING_POLLING_INTERVAL: "2",
            CARTESI_SLING_TEMPLATE_PATH:
                "/var/lib/cartesi-rollups-node/template/image",
        });
        // the machine the node deploys, read-only
        expect(service?.volumes).toEqual([
            "./.cartesi:/var/lib/cartesi-rollups-node/template:ro",
        ]);
        expect(file.volumes).toBeUndefined();
    });

    it("should poll at least every second", () => {
        const [file] = compose(0.5);

        expect(file.services?.["prt-node-first"]?.environment).toMatchObject({
            CARTESI_SLING_POLLING_INTERVAL: "1",
        });
    });

    it("should copy a key file for the node and point it at the copy", () => {
        const [, file] = compose();
        const service = file.services?.["prt-node-mine"];
        const init = file.services?.["secret-init-prt-node-mine"];

        expect(service?.environment).toMatchObject({
            CARTESI_SLING_AUTH_PRIVATE_KEY_FILE: "/run/secrets/prt-node-mine",
        });
        expect(service?.environment).not.toHaveProperty(
            "CARTESI_SLING_AUTH_PRIVATE_KEY",
        );
        expect(service?.depends_on).toEqual({
            anvil: { condition: "service_healthy" },
            "secret-init-prt-node-mine": {
                condition: "service_completed_successfully",
            },
        });
        expect(service?.volumes).toEqual([
            "./.cartesi:/var/lib/cartesi-rollups-node/template:ro",
            "prt_node_mine_secrets:/run/secrets:ro",
        ]);
        expect(init?.image).toBe("cartesi/rollups-runtime:devel");
        expect(init?.user).toBe("root");
        expect(init?.command).toEqual([
            `find /dst -mindepth 1 -delete\ninstall -o cartesi -g cartesi -m 0400 /src/prt-node-mine /dst/prt-node-mine`,
        ]);
        expect(init?.volumes).toEqual([
            {
                type: "bind",
                source: keyFile,
                target: "/src/prt-node-mine",
                read_only: true,
                bind: { create_host_path: false },
            },
            "prt_node_mine_secrets:/dst",
        ]);
        expect(file.volumes).toEqual({ prt_node_mine_secrets: {} });
    });

    // the key never leaves the file
    it("should not put a key file's key anywhere in the compose file", () => {
        const [, file] = compose();

        expect(JSON.stringify(file)).not.toContain(ownKey.slice(2));
    });

    // `cartesi logs` tells the PRT nodes from the rest of the environment by
    // name; a label holding `-` must not make the installer of another node
    it("should tell a node's service from its key file installer", () => {
        const [, file] = compose();

        expect(
            Object.keys(file.services ?? {}).filter(isPrtNodeService),
        ).toEqual(["prt-node-mine"]);
        expect(isPrtNodeService(prtNodeServiceName("x-secret-init"))).toBe(
            true,
        );
        expect(isPrtNodeService("secret-init-prt-node-x-secret-init")).toBe(
            false,
        );
        expect(isPrtNodeService("rollups_node")).toBe(false);
    });

    // the sling node takes no flag: the same binary claims either way, and
    // learns from the chain whether it also holds a sentry slot
    it("should run a validator as it runs a sentry, told apart by its signer", () => {
        const [validator, sentry] = buildPrtNodes({
            application,
            blockTime: 2,
            imageTag: "devel",
            nodes: resolvePrtNodes({
                nodes: {
                    blue: { type: "sling", sentry: false },
                    green: { type: "sling", sentry: true },
                },
            }).nodes,
        });
        const envOf = (file: ComposeFile, service: string) =>
            (file.services?.[service]?.environment ?? {}) as Record<
                string,
                string
            >;
        const { CARTESI_SLING_AUTH_PRIVATE_KEY: _, ...validatorEnv } = envOf(
            validator,
            "prt-node-blue",
        );
        const { CARTESI_SLING_AUTH_PRIVATE_KEY: __, ...sentryEnv } = envOf(
            sentry,
            "prt-node-green",
        );

        expect(Object.keys(validator.services ?? {})).toEqual([
            "prt-node-blue",
        ]);
        expect(validatorEnv).toEqual(sentryEnv);
        expect(envOf(validator, "prt-node-blue")).toMatchObject({
            CARTESI_SLING_AUTH_PRIVATE_KEY: getDevnetAccount(20).privateKey,
        });
    });
});

/**
 * The crisium player: a sentinel on no account, or a validator signing through
 * a keystore the init service makes from its key. The init also stores the
 * checkpoint of epoch 0, so every crisium node has one.
 */
describe("Compose crisium services", () => {
    const application: Address = "0x1111111111111111111111111111111111111111";
    const ownKey = generatePrivateKey();
    let keyFile: string;
    let handlerFile: string;

    beforeAll(() => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prt-crisium-"));
        keyFile = path.join(dir, "red.key");
        fs.writeFileSync(keyFile, ownKey);
        handlerFile = path.join(dir, "handlers", "alerts.lua");
        fs.mkdirSync(path.dirname(handlerFile));
        fs.writeFileSync(handlerFile, "return function() end");
    });

    afterAll(() => fs.rmSync(path.dirname(keyFile), { recursive: true }));

    const compose = () =>
        buildPrtNodes({
            application,
            blockTime: 2,
            imageTag: "devel",
            nodes: resolvePrtNodes({
                nodes: {
                    watch: { type: "crisium", sentry: false, mode: "sentinel" },
                    red: {
                        type: "crisium",
                        sentry: false,
                        mode: "validator",
                        kind: "honest",
                    },
                    own: {
                        type: "crisium",
                        sentry: false,
                        mode: "validator",
                        kind: "honest",
                        privateKeyFile: keyFile,
                    },
                    troll: {
                        type: "crisium",
                        sentry: false,
                        mode: "validator",
                        kind: "vandal",
                        inputPolicy: "safe",
                        disputePolicy: 3,
                    },
                    alert: {
                        type: "crisium",
                        sentry: false,
                        mode: "sentinel",
                        anomalyHandler: handlerFile,
                    },
                },
            }).nodes,
        });
    const DATA = "/var/lib/cartesi-rollups-node/snapshots";
    const LUA_PATH = "/opt/cartesi/prt/recipes/?.lua;;";
    const args = (label: string, mode: string, pollInterval = 2) => [
        "lua5.4",
        "/opt/cartesi/prt/recipes/crisium.lua",
        "--rpc=http://anvil:8545",
        "--ws=ws://anvil:8545",
        `--application=${application}`,
        `--label=${label}`,
        `--poll-interval=${pollInterval}`,
        "--dave=/opt/cartesi/dave",
        `--state=${DATA}/state`,
        `--checkpoints=${DATA}/checkpoints`,
        `--mode=${mode}`,
    ];

    it("should compose a node and its init service per entry", () => {
        const files = compose();

        expect(files.map((file) => Object.keys(file.services ?? {}))).toEqual([
            ["prt-node-watch", "secret-init-prt-node-watch"],
            ["prt-node-red", "secret-init-prt-node-red"],
            ["prt-node-own", "secret-init-prt-node-own"],
            ["prt-node-troll", "secret-init-prt-node-troll"],
            ["prt-node-alert", "secret-init-prt-node-alert"],
        ]);
        expect(
            Object.keys(files[0]?.services ?? {}).filter(isPrtNodeService),
        ).toEqual(["prt-node-watch"]);
    });

    it("should run a sentinel on its data volume, after the init stored epoch 0", () => {
        const [file] = compose();
        const service = file?.services?.["prt-node-watch"];
        const init = file?.services?.["secret-init-prt-node-watch"];

        expect(service).toEqual({
            image: "cartesi/rollups-runtime:devel",
            init: true,
            depends_on: {
                anvil: { condition: "service_healthy" },
                "secret-init-prt-node-watch": {
                    condition: "service_completed_successfully",
                },
            },
            command: args("watch", "sentinel"),
            environment: { LUA_PATH },
            volumes: [`prt_node_watch_data:${DATA}`],
        });
        expect(init).toEqual({
            image: "cartesi/rollups-runtime:devel",
            user: "root",
            restart: "no",
            depends_on: { anvil: { condition: "service_healthy" } },
            entrypoint: ["sh", "-ec"],
            command: [
                [
                    "find /dst -mindepth 1 -delete",
                    "install -d -o cartesi -g cartesi /dst/state /dst/checkpoints",
                    `lua5.4 /opt/cartesi/prt/store-first-checkpoint.lua http://anvil:8545 ${application} /var/lib/cartesi-rollups-node/template/image /opt/cartesi/dave /dst/checkpoints/epoch-0`,
                    "chown -R cartesi:cartesi /dst",
                ].join("\n"),
            ],
            environment: { LUA_PATH },
            volumes: [
                "./.cartesi:/var/lib/cartesi-rollups-node/template:ro",
                "prt_node_watch_data:/dst",
            ],
        });
        expect(file?.volumes).toEqual({ prt_node_watch_data: {} });
        expect(file?.configs).toBeUndefined();
    });

    it("should sign a validator with a keystore made from the pool key", () => {
        const [, file] = compose();
        const service = file?.services?.["prt-node-red"];
        const init = file?.services?.["secret-init-prt-node-red"];

        expect(service?.command).toEqual([
            ...args("red", "validator"),
            "--kind=honest",
            `--keystore=${DATA}/keystore/prt-node-red`,
            `--password-file=${DATA}/password`,
        ]);
        expect(service?.environment).toEqual({ LUA_PATH });
        expect(init?.environment).toEqual({
            LUA_PATH,
            PRT_NODE_PRIVATE_KEY: getDevnetAccount(20).privateKey,
        });
        // compose would otherwise interpolate the shell's $
        expect(init?.command).toEqual([
            expect.stringContaining(
                'cast wallet import prt-node-red --keystore-dir /dst/keystore --private-key "$$PRT_NODE_PRIVATE_KEY" --unsafe-password "$$(cat /dst/password)" > /dev/null',
            ),
        ]);
        expect(init?.command).toEqual([
            expect.stringContaining(
                "chmod 0400 /dst/keystore/prt-node-red /dst/password",
            ),
        ]);
    });

    it("should read a key file in the init service and never copy its key", () => {
        const [, , file] = compose();
        const init = file?.services?.["secret-init-prt-node-own"];

        expect(init?.environment).toEqual({ LUA_PATH });
        expect(init?.command).toEqual([
            expect.stringContaining(
                `--private-key "$$(head -n 1 /src/prt-node-own | tr -d '[:space:]')"`,
            ),
        ]);
        expect(init?.volumes).toEqual([
            {
                type: "bind",
                source: keyFile,
                target: "/src/prt-node-own",
                read_only: true,
                bind: { create_host_path: false },
            },
            "./.cartesi:/var/lib/cartesi-rollups-node/template:ro",
            "prt_node_own_data:/dst",
        ]);
        expect(JSON.stringify(file)).not.toContain(ownKey.slice(2));
    });

    it("should pass the player's settings through, polling at least every second", () => {
        const [, , , file] = compose();
        const [quiet] = buildPrtNodes({
            application,
            blockTime: 0.5,
            imageTag: "devel",
            nodes: resolvePrtNodes({
                nodes: {
                    quiet: {
                        type: "crisium",
                        sentry: false,
                        mode: "sentinel",
                        warningBlocks: 0,
                    },
                },
            }).nodes,
        });

        expect(file?.services?.["prt-node-troll"]?.command).toEqual([
            ...args("troll", "validator"),
            "--kind=vandal",
            `--keystore=${DATA}/keystore/prt-node-troll`,
            `--password-file=${DATA}/password`,
            "--input-policy=safe",
            "--dispute-policy=3",
        ]);
        expect(quiet?.services?.["prt-node-quiet"]?.command).toEqual([
            ...args("quiet", "sentinel", 1),
            "--warning-blocks=0",
        ]);
    });

    // the handler's directory is mounted whole, after the recipes on the path,
    // so the module may require helpers next to it and shadows no recipe
    it("should mount an anomaly handler's directory and point the player at it", () => {
        const [, , , , file] = compose();
        const service = file?.services?.["prt-node-alert"];
        const init = file?.services?.["secret-init-prt-node-alert"];

        expect(service?.command).toEqual([
            ...args("alert", "sentinel"),
            "--anomaly-handler=alerts",
        ]);
        expect(service?.environment).toEqual({
            LUA_PATH:
                "/opt/cartesi/prt/recipes/?.lua;/opt/cartesi/prt/handler/?.lua;;",
        });
        expect(service?.volumes).toEqual([
            `prt_node_alert_data:${DATA}`,
            {
                type: "bind",
                source: path.dirname(handlerFile),
                target: "/opt/cartesi/prt/handler",
                read_only: true,
                bind: { create_host_path: false },
            },
        ]);
        // the init service runs no player
        expect(init?.environment).toEqual({ LUA_PATH });
        expect(init?.volumes).toEqual([
            "./.cartesi:/var/lib/cartesi-rollups-node/template:ro",
            "prt_node_alert_data:/dst",
        ]);
    });

    it("should escape a $ in the handler's directory, as compose reads it", () => {
        const dir = path.join(path.dirname(keyFile), "pay$load");
        fs.mkdirSync(dir);
        const handler = path.join(dir, "alerts.lua");
        fs.writeFileSync(handler, "return function() end");
        const [file] = buildPrtNodes({
            application,
            blockTime: 2,
            imageTag: "devel",
            nodes: resolvePrtNodes({
                nodes: {
                    alert: {
                        type: "crisium",
                        sentry: false,
                        mode: "sentinel",
                        anomalyHandler: handler,
                    },
                },
            }).nodes,
        });

        expect(file?.services?.["prt-node-alert"]?.volumes?.[1]).toMatchObject({
            source: dir.replace("$", "$$$$"),
        });
    });
});
