import { describe, expect, it } from "bun:test";
import buildNodeCompose, {
    getNodeAllowedVariables,
    nodeAllowedEnvironmentVariables,
    type ServiceOptions,
} from "../../../src/compose/node.js";
import {
    applicationFactoryAddress,
    inputBoxAddress,
    selfHostedApplicationFactoryAddress,
} from "../../../src/contracts.js";

describe("Compose node service", () => {
    describe("Node allowed environment variables", () => {
        it("should match the exact fixed list of allowed variable names", () => {
            expect(nodeAllowedEnvironmentVariables).toEqual([
                "CARTESI_AUTH_KIND",
                "CARTESI_AUTH_MNEMONIC",
                "CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX",
                "CARTESI_AUTH_MNEMONIC_FILE",
                "CARTESI_AUTH_PRIVATE_KEY",
                "CARTESI_AUTH_PRIVATE_KEY_FILE",
                "CARTESI_BLOCKCHAIN_DEFAULT_BLOCK",
                "CARTESI_BLOCKCHAIN_HTTP_AUTHORIZATION",
                "CARTESI_BLOCKCHAIN_HTTP_ENDPOINT",
                "CARTESI_BLOCKCHAIN_ID",
                "CARTESI_CONTRACTS_APPLICATION_FACTORY_ADDRESS",
                "CARTESI_CONTRACTS_AUTHORITY_FACTORY_ADDRESS",
                "CARTESI_CONTRACTS_DAVE_APP_FACTORY_ADDRESS",
                "CARTESI_CONTRACTS_INPUT_BOX_ADDRESS",
                "CARTESI_CONTRACTS_QUORUM_FACTORY_ADDRESS",
                "CARTESI_CONTRACTS_SELF_HOSTED_APPLICATION_FACTORY_ADDRESS",
                "CARTESI_DATABASE_CONNECTION",
                "CARTESI_LOG_LEVEL",
                "CARTESI_LOG_LEVEL_ADVANCER",
                "CARTESI_LOG_LEVEL_CLAIMER",
                "CARTESI_LOG_LEVEL_EVM_READER",
                "CARTESI_LOG_LEVEL_JSONRPC_API",
                "CARTESI_LOG_LEVEL_PRT",
                "CARTESI_LOG_LEVEL_VALIDATOR",
                "CARTESI_JSONRPC_MACHINE_LOG_LEVEL",
                "CARTESI_PRT_AUTH_KIND",
                "CARTESI_PRT_AUTH_MNEMONIC",
                "CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX",
                "CARTESI_PRT_AUTH_MNEMONIC_FILE",
                "CARTESI_PRT_AUTH_PRIVATE_KEY",
                "CARTESI_PRT_AUTH_PRIVATE_KEY_FILE",
                "CARTESI_SNAPSHOTS_DIR",
            ]);
        });
    });

    describe("getNodeAllowedVariables function", () => {
        it("should return an empty object when called with no arguments", () => {
            expect(getNodeAllowedVariables()).toEqual({});
        });

        it("should return an empty object when called with undefined", () => {
            expect(getNodeAllowedVariables(undefined)).toEqual({});
        });

        it("should return an empty object when input has no matching keys", () => {
            const result = getNodeAllowedVariables({
                FOO: "bar",
                SOME_OTHER_VAR: "value",
            });
            expect(result).toEqual({});
        });

        it("should pass the claimer auth variables through and drop the kms key id", () => {
            const result = getNodeAllowedVariables({
                CARTESI_AUTH_KIND: "private_key",
                CARTESI_AUTH_PRIVATE_KEY: "0xkey",
                CARTESI_PRT_AUTH_AWS_KMS_KEY_ID: "alias/signer",
            });

            expect(result).toStrictEqual({
                CARTESI_AUTH_KIND: "private_key",
                CARTESI_AUTH_PRIVATE_KEY: "0xkey",
            });
            // the aws kind cannot be configured through CARTESI_ variables
            expect(result).not.toHaveProperty(
                "CARTESI_PRT_AUTH_AWS_KMS_KEY_ID",
            );
        });

        it("should return only allowed variables from the input", () => {
            const result = getNodeAllowedVariables({
                CARTESI_LOG_LEVEL: "debug",
                CARTESI_SNAPSHOTS_DIR: "/tmp/snapshots",
                FOO: "should-be-excluded",
            });

            expect(result).toStrictEqual({
                CARTESI_LOG_LEVEL: "debug",
                CARTESI_SNAPSHOTS_DIR: "/tmp/snapshots",
            });
            expect(result).not.toHaveProperty("FOO");
        });

        it("should exclude variables with undefined values", () => {
            const input: Record<string, string> = {
                CARTESI_LOG_LEVEL: "info",
            };
            // Simulate a key present but set to undefined via coercion
            (input as Record<string, unknown>).CARTESI_SNAPSHOTS_DIR =
                undefined;

            const result = getNodeAllowedVariables(input);
            expect(result).toEqual({ CARTESI_LOG_LEVEL: "info" });
            expect(result).not.toHaveProperty("CARTESI_SNAPSHOTS_DIR");
        });

        it("should exclude variables with null values", () => {
            const input: Record<string, unknown> = {
                CARTESI_LOG_LEVEL: "warn",
                CARTESI_DATABASE_CONNECTION: null,
            };

            const result = getNodeAllowedVariables(
                input as Record<string, string>,
            );
            expect(result).toEqual({ CARTESI_LOG_LEVEL: "warn" });
            expect(result).not.toHaveProperty("CARTESI_DATABASE_CONNECTION");
        });

        it("should exclude variables with empty values", () => {
            const result = getNodeAllowedVariables({
                CARTESI_LOG_LEVEL: "warn",
                CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX: "",
                CARTESI_AUTH_MNEMONIC_FILE: "",
            });
            expect(result).toEqual({ CARTESI_LOG_LEVEL: "warn" });
        });

        it("should pass through all allowed variables when every allowed key is present", () => {
            const input = Object.fromEntries(
                nodeAllowedEnvironmentVariables.map((k) => [k, `value-${k}`]),
            );
            const result = getNodeAllowedVariables(input);
            expect(Object.keys(result).sort()).toEqual(
                [...nodeAllowedEnvironmentVariables].sort(),
            );
        });

        it("should not include non-CARTESI_ keys even if they look similar", () => {
            const result = getNodeAllowedVariables({
                CARTESI_LOG_LEVEL: "info",
                XCARTESI_LOG_LEVEL: "debug",
                CARTESI_LOG_LEVEL_EXTRA: "warn", // not in allow-list
            });

            expect(result).toEqual({ CARTESI_LOG_LEVEL: "info" });
            expect(result).not.toHaveProperty("XCARTESI_LOG_LEVEL");
            expect(result).not.toHaveProperty("CARTESI_LOG_LEVEL_EXTRA");
        });

        it("should preserve original string values without transformation", () => {
            const result = getNodeAllowedVariables({
                CARTESI_AUTH_MNEMONIC: "test test test junk",
                CARTESI_BLOCKCHAIN_ID: "31337",
            });
            expect(result.CARTESI_AUTH_MNEMONIC).toBe("test test test junk");
            expect(result.CARTESI_BLOCKCHAIN_ID).toBe("31337");
        });
    });

    describe("Node service builder (buildNodeCompose)", () => {
        const baseOptions: ServiceOptions = {
            databasePassword: "secret",
            databaseHost: "db",
            databasePort: 5432,
            defaultBlock: "latest",
            imageTag: "latest",
            logLevel: "info",
        };

        it("should return a compose file config with configs related to the rollups_node_proxy", () => {
            const compose = buildNodeCompose(baseOptions);

            expect(compose.configs).toHaveProperty("rollups_node_proxy");
            const proxyConfig = compose.configs?.rollups_node_proxy;
            expect(proxyConfig).toHaveProperty("content");
        });
        it("should return a compose file config with services including rollups_node and proxy services", () => {
            const compose = buildNodeCompose(baseOptions);
            expect(compose.services).toHaveProperty("rollups_node");
            expect(compose.services).toHaveProperty("proxy");
        });

        it("should include the rollups-node config in proxy service", () => {
            const compose = buildNodeCompose(baseOptions);
            const proxyConfigs = compose.services?.proxy?.configs ?? [];

            expect(proxyConfigs).toHaveLength(1);
            expect(proxyConfigs).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        source: "rollups_node_proxy",
                        target: "/etc/traefik/conf.d/rollups-node.yaml",
                    }),
                ]),
            );
        });

        it("should set the rollups_node image using the provided imageTag", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                imageTag: "1.2.3",
            });
            expect(compose.services?.rollups_node?.image).toBe(
                "cartesi/rollups-runtime:1.2.3",
            );
        });

        it("should default to latest image tag when imageTag is omitted", () => {
            const compose = buildNodeCompose(baseOptions);
            expect(compose.services?.rollups_node?.image).toBe(
                "cartesi/rollups-runtime:latest",
            );
        });

        it("should pass sensible environment variables defaults for the rollups_node service", () => {
            const compose = buildNodeCompose(baseOptions);

            const env = compose.services?.rollups_node?.environment ?? {};

            expect(Object.keys(env)).toHaveLength(13);

            expect(env).toHaveProperty(
                "CARTESI_AUTH_MNEMONIC",
                "test test test test test test test test test test test junk",
            );

            // devnet accounts 30 and 31, so accounts 0 to 9 are the developer's
            expect(env).toHaveProperty(
                "CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX",
                "30",
            );
            expect(env).toHaveProperty(
                "CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX",
                "31",
            );
            expect(env).toHaveProperty(
                "CARTESI_BLOCKCHAIN_DEFAULT_BLOCK",
                "latest",
            );
            expect(env).toHaveProperty(
                "CARTESI_BLOCKCHAIN_HTTP_ENDPOINT",
                "http://anvil:8545",
            );
            expect(env).toHaveProperty("CARTESI_BLOCKCHAIN_ID", "31337");
            expect(env).toHaveProperty(
                "CARTESI_CONTRACTS_APPLICATION_FACTORY_ADDRESS",
                applicationFactoryAddress,
            );
            expect(env).toHaveProperty(
                "CARTESI_CONTRACTS_INPUT_BOX_ADDRESS",
                inputBoxAddress,
            );
            expect(env).toHaveProperty(
                "CARTESI_CONTRACTS_SELF_HOSTED_APPLICATION_FACTORY_ADDRESS",
                selfHostedApplicationFactoryAddress,
            );
            expect(env).toHaveProperty(
                "CARTESI_DATABASE_CONNECTION",
                "postgres://postgres:secret@db:5432/rollupsdb?sslmode=disable",
            );
            expect(env).toHaveProperty("CARTESI_LOG_LEVEL", "info");
            expect(env).toHaveProperty(
                "CARTESI_SNAPSHOTS_DIR",
                "/var/lib/cartesi-rollups-node/snapshots",
            );
        });

        it("should set PRT auth even when not running with prt", () => {
            const compose = buildNodeCompose(baseOptions);

            const env = compose.services?.rollups_node?.environment ?? {};

            // the node starts PRT on every run, so the signer is always needed
            expect(env).toHaveProperty(
                "CARTESI_PRT_AUTH_MNEMONIC",
                "test test test test test test test test test test test junk",
            );
        });

        it("should pass the devnet mnemonic as PRT auth when running with prt", () => {
            const compose = buildNodeCompose({ ...baseOptions, prt: true });

            const env = compose.services?.rollups_node?.environment ?? {};

            // the node defaults CARTESI_PRT_AUTH_KIND to "mnemonic" but has no
            // default mnemonic, so the PRT service cannot start without this
            expect(env).toHaveProperty(
                "CARTESI_PRT_AUTH_MNEMONIC",
                "test test test test test test test test test test test junk",
            );
            expect(env).toHaveProperty(
                "CARTESI_AUTH_MNEMONIC",
                "test test test test test test test test test test test junk",
            );
        });

        it("should use a custom mnemonic for PRT auth when one is given", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                prt: true,
                mnemonic: "custom mnemonic",
            });

            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).toHaveProperty(
                "CARTESI_PRT_AUTH_MNEMONIC",
                "custom mnemonic",
            );
        });

        it("should submit claims by default", () => {
            const env =
                buildNodeCompose({ ...baseOptions, prt: true }).services
                    ?.rollups_node?.environment ?? {};

            expect(env).not.toHaveProperty(
                "CARTESI_FEATURE_CLAIM_SUBMISSION_ENABLED",
            );
        });

        // with a sling claimer the node follows the tournaments and records
        // settled epochs, and needs no PRT signer
        it("should run in reader mode without a PRT signer when a sling node claims", () => {
            const env =
                buildNodeCompose({
                    ...baseOptions,
                    prt: true,
                    claimSubmission: false,
                }).services?.rollups_node?.environment ?? {};

            expect(env).toHaveProperty(
                "CARTESI_FEATURE_CLAIM_SUBMISSION_ENABLED",
                "false",
            );
            expect(env).not.toHaveProperty("CARTESI_PRT_AUTH_MNEMONIC");
            // the deploy still signs with the claimer auth
            expect(env).toHaveProperty(
                "CARTESI_AUTH_MNEMONIC",
                "test test test test test test test test test test test junk",
            );
        });

        it("should drop the host's PRT auth variables in reader mode", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                prt: true,
                claimSubmission: false,
                cartesiEnvironmentVariables: {
                    CARTESI_AUTH_KIND: "private_key_file",
                    CARTESI_AUTH_PRIVATE_KEY_FILE: "secrets/claimer.key",
                    CARTESI_PRT_AUTH_KIND: "private_key",
                    CARTESI_PRT_AUTH_PRIVATE_KEY: "0xprt",
                    CARTESI_PRT_AUTH_MNEMONIC_FILE: "/keys/prt",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).toHaveProperty("CARTESI_AUTH_KIND", "private_key_file");
            expect(env).toHaveProperty(
                "CARTESI_AUTH_PRIVATE_KEY_FILE",
                "/run/secrets/cartesi_auth_private_key_file",
            );
            expect(env).not.toHaveProperty("CARTESI_PRT_AUTH_KIND");
            expect(env).not.toHaveProperty("CARTESI_PRT_AUTH_PRIVATE_KEY");
            expect(env).not.toHaveProperty("CARTESI_PRT_AUTH_MNEMONIC_FILE");
            // only the claimer's key file is copied
            expect(compose.services?.["node-secret-init"]?.command).toEqual([
                [
                    "find /dst -mindepth 1 -delete",
                    "install -o cartesi -g cartesi -m 0400 /src/cartesi_auth_private_key_file /dst/cartesi_auth_private_key_file",
                ].join("\n"),
            ]);
        });

        it("should keep the CLI's defaults when the host sets a variable to empty", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX: "",
                    CARTESI_AUTH_MNEMONIC_FILE: "",
                    CARTESI_LOG_LEVEL: "",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).toHaveProperty(
                "CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX",
                "30",
            );
            expect(env).toHaveProperty("CARTESI_AUTH_MNEMONIC");
            expect(env).not.toHaveProperty("CARTESI_AUTH_MNEMONIC_FILE");
            expect(env).toHaveProperty("CARTESI_LOG_LEVEL", "info");
        });

        it("should pass cartesiEnvironmentVariables that are in the allow-list to the service", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX: "5",
                    CARTESI_LOG_LEVEL: "debug",
                    CARTESI_SNAPSHOTS_DIR: "/tmp/snapshots",
                    NOT_ALLOWED: "should-be-dropped",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).toHaveProperty(
                "CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX",
                "5",
            );
            expect(env).toHaveProperty("CARTESI_LOG_LEVEL", "debug");
            expect(env).toHaveProperty(
                "CARTESI_SNAPSHOTS_DIR",
                "/tmp/snapshots",
            );
            expect(env).not.toHaveProperty("NOT_ALLOWED");
        });

        // the node's own defaults are accounts 0 and 6 of the mnemonic
        it("should keep the node's own account indexes with the host's mnemonic", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_AUTH_MNEMONIC: "my own mnemonic",
                    CARTESI_PRT_AUTH_MNEMONIC: "my own mnemonic",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).toHaveProperty(
                "CARTESI_AUTH_MNEMONIC",
                "my own mnemonic",
            );
            expect(env).not.toHaveProperty(
                "CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX",
            );
            expect(env).not.toHaveProperty(
                "CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX",
            );
        });

        it("should keep the node's own account indexes with a custom mnemonic", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                mnemonic: "custom mnemonic",
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).not.toHaveProperty(
                "CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX",
            );
            expect(env).not.toHaveProperty(
                "CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX",
            );
        });

        it("should sign PRT with devnet account 31 when only the claimer is the host's", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_AUTH_MNEMONIC: "my own mnemonic",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).not.toHaveProperty(
                "CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX",
            );
            expect(env).toHaveProperty(
                "CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX",
                "31",
            );
        });

        it("should have no PRT account index in reader mode", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                claimSubmission: false,
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).not.toHaveProperty(
                "CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX",
            );
        });

        it("should override default env vars with allowed-cartesi-environment-variables that are provided", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                logLevel: "info",
                cartesiEnvironmentVariables: {
                    CARTESI_LOG_LEVEL: "warn",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};
            expect(env).toHaveProperty("CARTESI_LOG_LEVEL", "warn");
        });

        // compose interpolates `$name` in the file it reads, so a host value
        // must reach it as `$$`, which compose turns back into `$`
        it("should escape the $ in host variables for compose", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_BLOCKCHAIN_HTTP_ENDPOINT:
                        "https://alice:s3cr$t@rpc.example.com/$key",
                    CARTESI_LOG_LEVEL: "warn",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).toHaveProperty(
                "CARTESI_BLOCKCHAIN_HTTP_ENDPOINT",
                "https://alice:s3cr$$t@rpc.example.com/$$key",
            );
            expect(env).toHaveProperty("CARTESI_LOG_LEVEL", "warn");
        });

        // only the path would reach the container otherwise, and the node
        // couldn't open the file
        // a bind mount would keep the host's owner and mode, which the node's
        // user may not read, so an init service hands the node copies it owns
        it("should copy the key files the host names for the node", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_AUTH_KIND: "private_key_file",
                    CARTESI_AUTH_PRIVATE_KEY_FILE: "secrets/claimer.key",
                    CARTESI_PRT_AUTH_MNEMONIC_FILE: "/keys/prt$1",
                },
            });
            const init = compose.services?.["node-secret-init"];
            const service = compose.services?.rollups_node;

            expect(init).toMatchObject({
                image: "cartesi/rollups-runtime:latest",
                network_mode: "none",
                restart: "no",
                user: "root",
            });
            expect(init?.command).toEqual([
                [
                    "find /dst -mindepth 1 -delete",
                    "install -o cartesi -g cartesi -m 0400 /src/cartesi_auth_private_key_file /dst/cartesi_auth_private_key_file",
                    "install -o cartesi -g cartesi -m 0400 /src/cartesi_prt_auth_mnemonic_file /dst/cartesi_prt_auth_mnemonic_file",
                ].join("\n"),
            ]);
            expect(init?.volumes).toEqual([
                {
                    type: "bind",
                    source: "secrets/claimer.key",
                    target: "/src/cartesi_auth_private_key_file",
                    read_only: true,
                    bind: { create_host_path: false },
                },
                {
                    type: "bind",
                    source: "/keys/prt$$1",
                    target: "/src/cartesi_prt_auth_mnemonic_file",
                    read_only: true,
                    bind: { create_host_path: false },
                },
                "node_secrets:/dst",
            ]);
            expect(compose.volumes).toEqual({ node_secrets: {} });
            expect(service?.depends_on).toMatchObject({
                "node-secret-init": {
                    condition: "service_completed_successfully",
                },
            });
            expect(service?.volumes).toContain("node_secrets:/run/secrets:ro");
            expect(service?.environment).toMatchObject({
                CARTESI_AUTH_KIND: "private_key_file",
                CARTESI_AUTH_PRIVATE_KEY_FILE:
                    "/run/secrets/cartesi_auth_private_key_file",
                CARTESI_PRT_AUTH_MNEMONIC_FILE:
                    "/run/secrets/cartesi_prt_auth_mnemonic_file",
            });
        });

        it("should not hide a mnemonic file the host names behind the devnet mnemonic", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_AUTH_MNEMONIC_FILE: "secrets/claimer.txt",
                    CARTESI_PRT_AUTH_MNEMONIC_FILE: "secrets/prt.txt",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            // the node reads an inline mnemonic before its file
            expect(env).not.toHaveProperty("CARTESI_AUTH_MNEMONIC");
            expect(env).not.toHaveProperty("CARTESI_PRT_AUTH_MNEMONIC");
            expect(env).toMatchObject({
                CARTESI_AUTH_MNEMONIC_FILE:
                    "/run/secrets/cartesi_auth_mnemonic_file",
                CARTESI_PRT_AUTH_MNEMONIC_FILE:
                    "/run/secrets/cartesi_prt_auth_mnemonic_file",
            });
        });

        it("should keep the devnet mnemonic of the signer whose file the host doesn't name", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_PRT_AUTH_MNEMONIC_FILE: "secrets/prt.txt",
                },
            });
            const env = compose.services?.rollups_node?.environment ?? {};

            expect(env).toHaveProperty(
                "CARTESI_AUTH_MNEMONIC",
                "test test test test test test test test test test test junk",
            );
            expect(env).not.toHaveProperty("CARTESI_PRT_AUTH_MNEMONIC");
        });

        it("should copy nothing when the host names no key file", () => {
            const compose = buildNodeCompose({
                ...baseOptions,
                cartesiEnvironmentVariables: {
                    CARTESI_AUTH_PRIVATE_KEY: "0xsecret",
                },
            });

            expect(compose.services).not.toHaveProperty("node-secret-init");
            expect(compose.volumes).toBeUndefined();
            expect(
                compose.services?.rollups_node?.depends_on,
            ).not.toHaveProperty("node-secret-init");
            expect(compose.services?.rollups_node?.volumes).toEqual([
                "./.cartesi:/var/lib/cartesi-rollups-node/snapshots:ro",
            ]);
        });

        it("should build the database connection string from provided property", () => {
            const compose = buildNodeCompose({
                databasePassword: "specialsecret",
            });
            const env = compose.services?.rollups_node?.environment ?? {};
            expect(env).toHaveProperty(
                "CARTESI_DATABASE_CONNECTION",
                "postgres://postgres:specialsecret@database:5432/rollupsdb?sslmode=disable",
            );
        });
    });
});
