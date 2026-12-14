import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { execa } from "execa";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cliPath } from "../devnet";

/**
 * Hosted RPC providers put the API key in the URL, and fail some requests:
 * over quota, a wrong key, an outage. The CLI must report the failure without
 * printing the key. Nothing here needs docker: every command fails on its
 * first request to the provider, a local stand-in answering HTTP 429.
 */

const KEY = "FAKEKEY0123";
const application = "0x1111111111111111111111111111111111111111";

describe("an RPC URL holding an API key", () => {
    let directory: string;
    const provider = Bun.serve({
        port: 0,
        fetch: () =>
            new Response(
                JSON.stringify({
                    jsonrpc: "2.0",
                    id: 1,
                    error: {
                        code: 429,
                        message: "project ID request rate exceeded",
                    },
                }),
                { status: 429 },
            ),
    });
    const url = `http://127.0.0.1:${provider.port}/v2/${KEY}?apikey=${KEY}`;

    beforeAll(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), "rpc-url-"));
    });

    afterAll(() => {
        provider.stop(true);
        fs.rmSync(directory, { force: true, recursive: true });
    });

    const cli = (args: string[]) =>
        execa("node", [cliPath, ...args], {
            all: true,
            cwd: directory,
            reject: false,
            stdin: "ignore",
        });

    it("should not print it when the fork provider fails", async () => {
        const { all, exitCode } = await cli([
            "run",
            "--project-name",
            `rpc-url-${process.pid}`,
            "--fork-url",
            url,
        ]);
        expect(exitCode).not.toBe(0);
        expect(all).toContain(`http://127.0.0.1:${provider.port}/<redacted>`);
        expect(all).not.toContain(KEY);
    }, 60_000);

    it("should not print it when send fails", async () => {
        const { all, exitCode } = await cli([
            "send",
            "--application",
            application,
            "--rpc-url",
            url,
            "--encoding",
            "string",
            "hello",
        ]);
        expect(exitCode).not.toBe(0);
        expect(all).toContain(
            `URL: http://127.0.0.1:${provider.port}/<redacted>`,
        );
        expect(all).not.toContain(KEY);
    }, 60_000);

    it("should not print it when a deposit fails", async () => {
        const { all, exitCode } = await cli([
            "deposit",
            "ether",
            "1",
            "--application",
            application,
            "--rpc-url",
            url,
        ]);
        expect(exitCode).not.toBe(0);
        expect(all).toContain(
            `URL: http://127.0.0.1:${provider.port}/<redacted>`,
        );
        expect(all).not.toContain(KEY);
    }, 60_000);

    it("should not print it when the URL isn't in normalized form", async () => {
        const { all, exitCode } = await cli([
            "send",
            "--application",
            application,
            "--rpc-url",
            `http://127.0.0.1:${provider.port}?apikey=${KEY}`,
            "--encoding",
            "string",
            "hello",
        ]);
        expect(exitCode).not.toBe(0);
        expect(all).toContain(
            `URL: http://127.0.0.1:${provider.port}/<redacted>`,
        );
        expect(all).not.toContain(KEY);
    }, 60_000);

    it("should refuse an RPC URL that isn't http(s), without printing it", async () => {
        const { all, exitCode } = await cli([
            "send",
            "--application",
            application,
            "--rpc-url",
            `127.0.0.1:${provider.port}/v2/${KEY}`,
            "--encoding",
            "string",
            "hello",
        ]);
        expect(exitCode).not.toBe(0);
        expect(all).toContain(
            "The RPC URL must be an http(s) URL with a DNS name or IP address",
        );
        expect(all).not.toContain(KEY);
    }, 60_000);

    it("should refuse an RPC URL with an invalid port, without printing it", async () => {
        const { all, exitCode } = await cli([
            "send",
            "--application",
            application,
            "--rpc-url",
            `http://127.0.0.1:99999/v2/${KEY}`,
            "--encoding",
            "string",
            "hello",
        ]);
        expect(exitCode).not.toBe(0);
        expect(all).toContain(
            "The RPC URL must be an http(s) URL with a DNS name or IP address",
        );
        expect(all).not.toContain(KEY);
    }, 60_000);

    it("should refuse a fork URL that isn't http(s), without printing it", async () => {
        const { all, exitCode } = await cli([
            "run",
            "--project-name",
            `rpc-url-${process.pid}`,
            "--fork-url",
            `htp://127.0.0.1:${provider.port}/v2/${KEY}`,
        ]);
        expect(exitCode).not.toBe(0);
        expect(all).toContain(
            "The fork URL must be an http(s) URL with a DNS name or IP address",
        );
        expect(all).not.toContain(KEY);
    }, 60_000);
});
