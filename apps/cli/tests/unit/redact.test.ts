import { describe, expect, it } from "bun:test";
import { HttpRequestError, RpcRequestError } from "viem";
import {
    describeRpcFailure,
    redactKnownUrls,
    redactUrl,
    urlOptionValues,
} from "../../src/redact.js";

describe("redactUrl", () => {
    it("should drop a key in the path", () => {
        expect(redactUrl("https://eth-mainnet.example.com/v2/SECRETKEY")).toBe(
            "https://eth-mainnet.example.com/<redacted>",
        );
    });

    it("should drop a key in the query", () => {
        expect(redactUrl("https://rpc.example.com/?apikey=SECRETKEY")).toBe(
            "https://rpc.example.com/<redacted>",
        );
        expect(redactUrl("https://rpc.example.com?token=SECRETKEY")).toBe(
            "https://rpc.example.com/<redacted>",
        );
    });

    it("should drop the credentials", () => {
        expect(redactUrl("http://dev:SECRETPASS@127.0.0.1:8545")).toBe(
            "http://127.0.0.1:8545/<redacted>",
        );
    });

    it("should keep a URL with nothing to hide", () => {
        expect(redactUrl("http://127.0.0.1:8545")).toBe(
            "http://127.0.0.1:8545",
        );
        expect(redactUrl("http://127.0.0.1:8545/")).toBe(
            "http://127.0.0.1:8545/",
        );
    });

    it("should not echo a value that isn't a URL", () => {
        expect(redactUrl("not a url SECRETKEY")).toBe("<redacted>");
    });
});

describe("redactKnownUrls", () => {
    const url = "http://127.0.0.1:8483/v2/SECRETKEY";

    it("should redact the given URL in an error message", () => {
        const message = [
            "Request exceeds defined limit.",
            "",
            "Status: 429",
            `URL: ${url}`,
            'Request body: {"method":"eth_blockNumber"}',
            "",
            "Docs: https://viem.sh/docs/clients/transports/http",
            "Version: viem@2.57.13",
        ].join("\n");

        const redacted = redactKnownUrls(message, [url]);

        expect(redacted).not.toContain("SECRETKEY");
        expect(redacted).toContain("URL: http://127.0.0.1:8483/<redacted>");
        expect(redacted).toContain("Status: 429");
    });

    // viem's documentation and 4byte links, and the devnet's own URL, hold no key
    it("should keep the URLs it wasn't given", () => {
        const text = [
            "Docs: https://viem.sh/docs/contract/simulateContract",
            "https://4byte.sourcify.dev/?q=0x01f89e1a",
            "http://127.0.0.1:6751/anvil",
        ].join("\n");
        expect(redactKnownUrls(text, [url])).toBe(text);
    });

    // a pattern for URLs in free text would stop at characters legal in a URL
    it("should redact the whole URL, whatever characters it holds", () => {
        const odd = "https://rpc.example.com/a'b<c>`d?key=SECRET";
        expect(redactKnownUrls(`at ${odd} failed`, [odd])).toBe(
            "at https://rpc.example.com/<redacted> failed",
        );
    });

    it("should redact the URL without its credentials", () => {
        const withCredentials = "http://dev:SECRETPASS@127.0.0.1:8545/v2/KEY";
        expect(
            redactKnownUrls("URL: http://127.0.0.1:8545/v2/KEY", [
                withCredentials,
            ]),
        ).toBe("URL: http://127.0.0.1:8545/<redacted>");
    });

    it("should redact the normalized form of the URL", () => {
        expect(
            redactKnownUrls("URL: http://localhost:8545/?apikey=KEY", [
                "http://localhost:8545?apikey=KEY",
            ]),
        ).toBe("URL: http://localhost:8545/<redacted>");
        expect(
            redactKnownUrls("URL: http://localhost:8545/v2/KEY", [
                "http://LOCALHOST:8545/v2/KEY",
            ]),
        ).toBe("URL: http://localhost:8545/<redacted>");
        expect(
            redactKnownUrls("URL: https://rpc.example.com/v2/KEY", [
                "https://rpc.example.com:443/v2/KEY",
            ]),
        ).toBe("URL: https://rpc.example.com/<redacted>");
    });

    it("should leave the text alone for a value that isn't an RPC URL", () => {
        const text = "HTTP request failed. URL: a";
        expect(redactKnownUrls(text, ["a"])).toBe(text);
    });

    it("should redact a URL with credentials once, in every form", () => {
        expect(
            redactKnownUrls("URL: http://u:p@h.example:1/", [
                "http://u:p@h.example:1",
            ]),
        ).toBe("URL: http://h.example:1/<redacted>");
    });

    it("should redact the trimmed form of a padded URL", () => {
        expect(
            redactKnownUrls("URL: http://LOCALHOST:8545/v2/KEY", [
                "http://LOCALHOST:8545/v2/KEY\r",
            ]),
        ).toBe("URL: http://localhost:8545/<redacted>");
    });

    it("should redact a URL padded with Unicode spaces", () => {
        for (const padding of ["\u00a0", "\ufeff", "\u2028"]) {
            expect(
                redactKnownUrls("URL: http://127.0.0.1:8545/v2/KEY", [
                    `${padding}http://127.0.0.1:8545/v2/KEY${padding}`,
                ]),
            ).toBe("URL: http://127.0.0.1:8545/<redacted>");
        }
    });

    it("should keep the text around a URL given with a leading space", () => {
        expect(
            redactKnownUrls("URL: http://127.0.0.1:8545/v2/KEY", [
                " http://127.0.0.1:8545/v2/KEY",
            ]),
        ).toBe("URL: http://127.0.0.1:8545/<redacted>");
    });

    it("should leave a URL with nothing to hide as it is", () => {
        const text = "at http://localhost:8545/ now";
        expect(redactKnownUrls(text, ["http://localhost:8545"])).toBe(text);
    });

    it("should redact every occurrence, and leave a text without them as is", () => {
        expect(redactKnownUrls(`${url} and ${url}`, [url])).toBe(
            "http://127.0.0.1:8483/<redacted> and http://127.0.0.1:8483/<redacted>",
        );
        expect(redactKnownUrls("Insufficient balance", [url])).toBe(
            "Insufficient balance",
        );
        expect(redactKnownUrls("text", [])).toBe("text");
    });
});

describe("urlOptionValues", () => {
    it("should find the RPC URLs given either way", () => {
        expect(
            urlOptionValues([
                "node",
                "cartesi",
                "send",
                "--rpc-url",
                "http://a/KEY1",
                "--fork-url=http://b/KEY2",
                "hello",
            ]),
        ).toEqual(["http://a/KEY1", "http://b/KEY2"]);
    });

    it("should ignore other options and a missing value", () => {
        expect(urlOptionValues(["--application", "0x1", "--rpc-url"])).toEqual(
            [],
        );
    });
});

describe("describeRpcFailure", () => {
    const url = "http://127.0.0.1:8483/v2/SECRETKEY";

    it("should tell the HTTP status, without the URL", () => {
        const reason = describeRpcFailure(
            new HttpRequestError({ status: 401, url }),
            url,
        );
        expect(reason).toBe("HTTP request failed. (HTTP 401)");
    });

    it("should find the status of an RPC error", () => {
        const reason = describeRpcFailure(
            new RpcRequestError({
                body: { method: "eth_chainId" },
                error: { code: 429, message: "rate exceeded" },
                status: 429,
                url,
            }),
            url,
        );
        expect(reason).toBe("RPC Request failed. (HTTP 429)");
    });

    it("should redact the URL in an error from any source", () => {
        expect(describeRpcFailure(new Error(`fetch ${url} failed`), url)).toBe(
            "fetch http://127.0.0.1:8483/<redacted> failed",
        );
    });
});
