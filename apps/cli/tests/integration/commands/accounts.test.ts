import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { execa } from "execa";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cliPath, devnetAccount } from "../devnet";

// cartesi accounts needs no environment: it reads cartesi.toml and the variables
describe("accounts", () => {
    let directory: string;
    // the command takes no --project-name, which runCli adds
    const accounts = (args: string[] = [], env?: Record<string, string>) =>
        execa("node", [cliPath, "accounts", ...args], {
            all: true,
            cwd: directory,
            env,
            reject: false,
        });

    beforeAll(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), "accounts-"));
        fs.writeFileSync(
            path.join(directory, "cartesi.toml"),
            `[nvrams.accounts]
size = "4Mi"
accounts_drive = true

[prt.nodes.ref]
type = "reference"

[prt.nodes.first]
type = "sling"
sentry = true

[prt.nodes.watch]
type = "crisium"
`,
        );
    });

    afterAll(() => {
        fs.rmSync(directory, { recursive: true, force: true });
    });

    it("should print a table of the accounts", async () => {
        const { all, exitCode, stdout } = await accounts();
        expect(exitCode, all).toBe(0);
        expect(stdout).toContain("Role");
        expect(stdout).toContain(devnetAccount(30));
        expect(stdout).toContain("node-prt, prt.ref");
    });

    it("should print the accounts as json", async () => {
        const { all, exitCode, stdout } = await accounts(["--json"]);
        expect(exitCode, all).toBe(0);
        const rows = JSON.parse(stdout) as { role: string; address?: string }[];
        expect(rows.find(({ role }) => role === "sender")?.address).toBe(
            devnetAccount(40),
        );
    });

    it("should print only the address of a role", async () => {
        const { all, exitCode, stdout } = await accounts(["guardian"]);
        expect(exitCode, all).toBe(0);
        expect(stdout).toBe(devnetAccount(32));
    });

    it("should print a PRT entry, and the reference's as the node's PRT signer", async () => {
        expect((await accounts(["prt.first"])).stdout).toBe(devnetAccount(20));
        expect((await accounts(["prt.ref"])).stdout).toBe(devnetAccount(31));
    });

    it("should print every account of a role, one per line", async () => {
        const { stdout } = await accounts(["bundler"]);
        expect(stdout.split("\n")).toEqual(
            [34, 35, 36, 37, 38, 39].map(devnetAccount),
        );
    });

    it("should fail for a role that signs nothing", async () => {
        const { exitCode, stderr, stdout } = await accounts(["prt.watch"]);
        expect(exitCode).toBe(1);
        expect(stdout).toBe("");
        expect(stderr).toContain("a crisium sentinel signs nothing");
    });

    it("should fail for an unknown role, listing the roles", async () => {
        const { exitCode, stderr } = await accounts(["nope"]);
        expect(exitCode).toBe(1);
        expect(stderr).toContain("Unknown role: nope. Roles: node, node-prt");
    });

    it("should follow the node's signer variables", async () => {
        const { all, exitCode, stdout } = await accounts(["node"], {
            CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX: "3",
        });
        expect(exitCode, all).toBe(0);
        expect(stdout).toBe(devnetAccount(3));
    });
});
