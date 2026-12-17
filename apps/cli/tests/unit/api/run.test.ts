import { afterAll, describe, expect, it } from "bun:test";
import { configureFork } from "../../../src/api/run.js";

const KEY = "FAKEKEY0123";

/**
 * Stand-ins of an RPC provider, with the key in the URL it is reached at, that
 * fail requests the way hosted providers do.
 */
const startProvider = (
    respond: (body: { id: number; method: string }) => Response,
) =>
    Bun.serve({
        port: 0,
        fetch: async (request) => {
            const body = (await request.json()) as {
                id: number;
                method: string;
            };
            return respond(body);
        },
    });

describe("configureFork", () => {
    const overQuota = startProvider(
        () =>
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
    );
    const rpcError = startProvider(
        ({ id }) =>
            new Response(
                JSON.stringify({
                    jsonrpc: "2.0",
                    id,
                    error: { code: -32000, message: "invalid project id" },
                }),
            ),
    );
    // healthy for eth_blockNumber, failing for eth_chainId
    const partial = startProvider(({ id, method }) =>
        method === "eth_blockNumber"
            ? new Response(
                  JSON.stringify({ jsonrpc: "2.0", id, result: "0x10" }),
              )
            : new Response("", { status: 429 }),
    );
    const healthy = startProvider(({ id, method }) =>
        Response.json({
            jsonrpc: "2.0",
            id,
            result: method === "eth_chainId" ? "0x1" : "0x10",
        }),
    );

    afterAll(() => {
        overQuota.stop(true);
        rpcError.stop(true);
        partial.stop(true);
        healthy.stop(true);
    });

    const forkUrl = (server: { port?: number }) =>
        `http://127.0.0.1:${server.port}/v2/${KEY}?apikey=${KEY}`;

    const failure = async (url: string, forkBlockNumber?: number) => {
        try {
            await configureFork({ forkBlockNumber, forkUrl: url });
        } catch (error: unknown) {
            return error as Error;
        }
        throw new Error("configureFork did not fail");
    };

    it("should not show the key when the provider is over quota", async () => {
        const error = await failure(forkUrl(overQuota));
        expect(error.message).toStartWith(
            `Unable to reach the fork RPC at http://127.0.0.1:${overQuota.port}/<redacted>: `,
        );
        expect(error.message).toEndWith("(HTTP 429)");
        expect(error.message).not.toContain(KEY);
        expect(error.cause).toBeUndefined();
    }, 30_000);

    it("should not show the key when the provider returns an RPC error", async () => {
        const error = await failure(forkUrl(rpcError));
        expect(error.message).not.toContain(KEY);
        expect(error.message).toContain(
            `http://127.0.0.1:${rpcError.port}/<redacted>`,
        );
    }, 30_000);

    it("should not show the key when only the chain id fails", async () => {
        const error = await failure(forkUrl(partial));
        expect(error.message).not.toContain(KEY);
    }, 30_000);

    it("should not show the key with an explicit fork block number", async () => {
        const error = await failure(forkUrl(overQuota), 5);
        expect(error.message).not.toContain(KEY);
    }, 30_000);

    it("should not show the key when the provider is down", async () => {
        // nothing listens on a stopped server's port
        const down = startProvider(() => new Response(""));
        const url = forkUrl(down);
        down.stop(true);
        const error = await failure(url);
        expect(error.message).not.toContain(KEY);
    }, 30_000);

    it("should take a URL with surrounding spaces", async () => {
        const url = forkUrl(healthy);
        expect(await configureFork({ forkUrl: ` ${url}\n` })).toEqual({
            blockNumber: 16n,
            chainId: 1,
            url,
        });
    });

    it("should refuse a URL that isn't http(s), without showing it", async () => {
        for (const url of [
            `127.0.0.1:1/v2/${KEY}`,
            `htp://127.0.0.1:1/v2/${KEY}`,
            `ws://127.0.0.1:1/v2/${KEY}`,
        ]) {
            const error = await failure(url);
            expect(error.message).toBe(
                "The fork URL must be an http(s) URL with a DNS name or IP address",
            );
        }
    });
});
