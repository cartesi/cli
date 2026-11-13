import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { execa } from "execa";
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { TEST_RUNTIME_VERSION } from "../config";
import { cliPath } from "../devnet";

/**
 * Covers what `cartesi run` checks before it starts anything. A dry run only
 * renders the compose configuration, so no environment is started and no
 * application needs to be built.
 */
describe("run", () => {
    let dir: string;

    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "run-"));
    });

    afterAll(() => fs.removeSync(dir));

    const dryRun = (args: string[], env?: Record<string, string>) =>
        execa(
            "node",
            [
                cliPath,
                "run",
                "--dry-run",
                "--runtime-version",
                TEST_RUNTIME_VERSION,
                ...args,
            ],
            { all: true, cwd: dir, env, reject: false },
        );

    describe("--default-block", () => {
        it("should pass a supported default block to the node", async () => {
            const { all, exitCode } = await dryRun(["--default-block", "safe"]);

            expect(exitCode, all).toBe(0);
            expect(all).toContain("CARTESI_BLOCKCHAIN_DEFAULT_BLOCK: safe");
        });

        // the node refuses to start with 'pending', so the CLI rejects it
        // before rendering anything
        it("should reject pending before rendering the configuration", async () => {
            const { all, exitCode } = await dryRun([
                "--default-block",
                "pending",
            ]);

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "Allowed choices are latest, safe, finalized",
            );
            expect(all).not.toContain("CARTESI_BLOCKCHAIN_DEFAULT_BLOCK");
        });
    });

    describe("host variables", () => {
        // compose prints the value it would pass as `$$`, the way it reads it
        // back; unescaped, it would have replaced `$t` with nothing
        it("should keep the $ in a forwarded node variable", async () => {
            const { all, exitCode } = await dryRun([], {
                CARTESI_BLOCKCHAIN_HTTP_AUTHORIZATION: "Bearer s3cr$t",
            });

            expect(exitCode, all).toBe(0);
            expect(all).toContain(
                "CARTESI_BLOCKCHAIN_HTTP_AUTHORIZATION: Bearer s3cr$$t",
            );
        });
    });

    describe("key files", () => {
        it("should hand the node a copy of a key file named on the host", async () => {
            fs.writeFileSync(path.join(dir, "claimer.key"), "0xsecret\n");

            const { all, exitCode } = await dryRun([], {
                CARTESI_AUTH_PRIVATE_KEY_FILE: "claimer.key",
            });

            expect(exitCode, all).toBe(0);
            expect(all).toContain(
                "CARTESI_AUTH_PRIVATE_KEY_FILE: /run/secrets/cartesi_auth_private_key_file",
            );
            expect(all).toContain("node-secret-init:");
            expect(all).toContain("condition: service_completed_successfully");
            expect(all).toContain(path.join(dir, "claimer.key"));
            expect(all).not.toContain("0xsecret");
        });

        it("should reject a missing key file before rendering", async () => {
            const { all, exitCode } = await dryRun([], {
                CARTESI_AUTH_PRIVATE_KEY_FILE: "missing.key",
            });

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                'CARTESI_AUTH_PRIVATE_KEY_FILE must name a readable file: "missing.key"',
            );
            expect(all).not.toContain("services:");
        });
    });

    describe("[prt]", () => {
        const sentries = `
[prt]
sentry_manager = "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc"

[prt.nodes.first]
type = "sling"
sentry = true

[prt.nodes.second]
type = "sling"
sentry = true
`;
        const config = (prt: string) => {
            const file = path.join(dir, "prt.toml");
            fs.writeFileSync(file, prt);
            return ["--config", file];
        };

        // the section is read even without --prt, so a mistake fails early
        it("should reject a duplicate sentry before rendering", async () => {
            const { all, exitCode } = await dryRun([
                "--prt",
                ...config(`${sentries}
[prt.nodes.third]
sentry = true
address = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"

[prt.nodes.fourth]
sentry = true
address = "0x70997970c51812dc3a010c7d01b50e0d17dc79c8"
`),
            ]);

            expect(exitCode).not.toBe(0);
            expect(all).toContain("[prt.nodes.fourth]");
            expect(all).toContain("is also the address of [prt.nodes.third]");
            expect(all).not.toContain("services:");
        });

        it("should ignore the section without --prt", async () => {
            const { all, exitCode } = await dryRun(config(sentries));

            expect(exitCode, all).toBe(0);
            expect(all).toContain(
                "the 'prt' configuration is ignored without --prt",
            );
            expect(all).toContain("services:");
        });

        it("should render the configuration with --prt and sentries", async () => {
            const { all, exitCode } = await dryRun([
                "--prt",
                ...config(sentries),
            ]);

            expect(exitCode, all).toBe(0);
            expect(all).not.toContain("ignored without --prt");
            expect(all).toContain("services:");
        });

        // a key file is read before anything starts, and never printed
        it("should reject a key file that doesn't match the address, before rendering", async () => {
            const named = privateKeyToAccount(generatePrivateKey());
            const fileKey = generatePrivateKey();
            const keyFile = path.join(dir, "sentry.key");
            fs.writeFileSync(keyFile, `${fileKey}\n`);

            const { all, exitCode } = await dryRun([
                "--prt",
                ...config(`
[prt.nodes.mine]
type = "sling"
sentry = true
address = "${named.address}"
private_key_file = "${keyFile}"
`),
            ]);

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                `private_key_file "${keyFile}" is the key of ${privateKeyToAccount(fileKey).address}, not ${named.address}`,
            );
            expect(all).not.toContain(fileKey.slice(2));
            expect(all).not.toContain("services:");
        });

        it("should reject a second reference node before rendering", async () => {
            const { all, exitCode } = await dryRun([
                "--prt",
                ...config(`
[prt.nodes.reference]
type = "reference"

[prt.nodes.node]
type = "reference"
`),
            ]);

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "Invalid [prt.nodes.node]: only one entry is the reference node, and [prt.nodes.reference] already is",
            );
            expect(all).not.toContain("services:");
        });

        // only the rollups-node can read instead of claiming, for now
        it("should reject claim on a sling node before rendering", async () => {
            const { all, exitCode } = await dryRun([
                "--prt",
                ...config('[prt.nodes.blue]\ntype = "sling"\nclaim = false\n'),
            ]);

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "Invalid [prt.nodes.blue]: claim isn't supported on a sling node yet: it always claims",
            );
            expect(all).not.toContain("services:");
        });

        // a crisium node submits no sentry claims; the PRT nodes themselves are
        // composed after the deploy, so a dry run only validates the entries
        it("should reject a crisium sentry before rendering", async () => {
            const { all, exitCode } = await dryRun([
                "--prt",
                ...config(
                    '[prt.nodes.watch]\ntype = "crisium"\nsentry = true\n',
                ),
            ]);

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "Invalid [prt.nodes.watch]: a crisium node can't be a sentry: it submits no sentry claims",
            );
            expect(all).not.toContain("services:");
        });

        // the handler's file is checked like a key file, before anything starts
        it("should reject a missing anomaly handler before rendering", async () => {
            const { all, exitCode } = await dryRun([
                "--prt",
                ...config(
                    '[prt.nodes.watch]\ntype = "crisium"\nanomaly_handler = "prt/alerts.lua"\n',
                ),
            ]);

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                `Invalid [prt.nodes.watch]: anomaly_handler "prt/alerts.lua" can't be read`,
            );
            expect(all).not.toContain("services:");
        });

        it("should render the configuration with crisium entries", async () => {
            const { all, exitCode } = await dryRun([
                "--prt",
                ...config(`
[prt.nodes.reference]
type = "reference"
claim = false

[prt.nodes.red]
type = "crisium"
mode = "validator"
kind = "vandal"

[prt.nodes.watch]
type = "crisium"
`),
            ]);

            expect(exitCode, all).toBe(0);
            expect(all).toContain("services:");
        });

        // an entry the CLI doesn't run is only there to be appointed
        it("should reject an appointed entry without sentry = true", async () => {
            const { all, exitCode } = await dryRun([
                "--prt",
                ...config(
                    '[prt.nodes.theirs]\naddress = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"\n',
                ),
            ]);

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "Invalid [prt.nodes.theirs]: an entry without a type is appointed only, so it needs sentry = true",
            );
            expect(all).not.toContain("services:");
        });

        // with claim = false the node follows the tournaments and records
        // settled epochs, and the host's PRT signer has no node to go to
        it("should render the node in reader mode with claim = false", async () => {
            const { all, exitCode } = await dryRun(
                [
                    "--prt",
                    ...config(`
[prt.nodes.reference]
type = "reference"
claim = false

[prt.nodes.blue]
type = "sling"

[prt.nodes.green]
type = "sling"
sentry = true
`),
                ],
                { CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX: "7" },
            );

            expect(exitCode, all).toBe(0);
            expect(all).toContain(
                'CARTESI_FEATURE_CLAIM_SUBMISSION_ENABLED: "false"',
            );
            // the warning names the variable, the rendered env must not
            expect(all).not.toContain("CARTESI_PRT_AUTH_MNEMONIC:");
            expect(all).toContain(
                "WARNING: CARTESI_PRT_AUTH_MNEMONIC_ACCOUNT_INDEX is set, but [prt.nodes.reference] has claim = false, so the rollups-node runs in reader mode with no PRT signer and the value is dropped",
            );
        });
    });

    describe("CARTESI_BLOCKCHAIN_HTTP_ENDPOINT", () => {
        it("should forward a supported endpoint to the node", async () => {
            const { all, exitCode } = await dryRun([], {
                CARTESI_BLOCKCHAIN_HTTP_ENDPOINT: "https://rpc.example.com/v1",
            });

            expect(exitCode, all).toBe(0);
            expect(all).toContain(
                "CARTESI_BLOCKCHAIN_HTTP_ENDPOINT: https://rpc.example.com/v1",
            );
        });

        // the node only fails once its container starts, and hides the value
        it("should reject an unsupported endpoint without showing it", async () => {
            const { all, exitCode } = await dryRun([], {
                CARTESI_BLOCKCHAIN_HTTP_ENDPOINT:
                    "wss://rpc.example.com/SECRET",
            });

            expect(exitCode).not.toBe(0);
            expect(all).toContain(
                "CARTESI_BLOCKCHAIN_HTTP_ENDPOINT must be an http(s) URL",
            );
            expect(all).not.toContain("SECRET");
            expect(all).not.toContain("services:");
        });
    });
});
