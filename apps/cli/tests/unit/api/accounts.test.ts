import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { accounts } from "../../../src/api/accounts.js";
import { getDevnetAccount } from "../../../src/devnet/accounts.js";

const devnet = (index: number) => getDevnetAccount(index).address;

describe("api/accounts", () => {
    let directory: string;
    const write = (name: string, content: string) => {
        const file = path.join(directory, name);
        fs.writeFileSync(file, content);
        return file;
    };

    beforeAll(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), "accounts-"));
    });

    afterAll(() => {
        fs.rmSync(directory, { recursive: true, force: true });
    });

    it("should read the guardian and the PRT entries of the config", () => {
        const config = write(
            "withdrawal.toml",
            `[nvrams.accounts]
size = "4Mi"
accounts_drive = true

[withdrawal]
guardian = "0x1111111111111111111111111111111111111111"

[prt.nodes.first]
type = "sling"
sentry = true
`,
        );
        const { accounts: rows } = accounts({ config, env: {} });
        expect(rows.find(({ role }) => role === "guardian")?.address).toBe(
            "0x1111111111111111111111111111111111111111",
        );
        expect(rows.find(({ role }) => role === "prt.first")?.address).toBe(
            devnet(20),
        );
    });

    it("should have no guardian without an accounts drive", () => {
        const config = write("plain.toml", "");
        const { accounts: rows } = accounts({ config, env: {} });
        expect(
            rows.find(({ role }) => role === "guardian")?.address,
        ).toBeUndefined();
    });

    it("should read the node's signer from the given variables, not the process's", () => {
        const config = write("env.toml", "");
        const { accounts: rows } = accounts({
            config,
            env: { CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX: "3" },
        });
        expect(rows.find(({ role }) => role === "node")?.address).toBe(
            devnet(3),
        );
    });
});
