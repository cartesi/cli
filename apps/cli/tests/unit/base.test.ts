import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    getMachineHash,
    isInteger,
    parseAddress,
    parseBigint,
    parseBigintList,
    parseHex,
    toAddress,
} from "../../src/base.js";
import { InvalidBuilderError } from "../../src/config.js";

describe("getMachineHash", () => {
    it("should fail on an invalid cartesi.toml instead of hashing with the default sdk image", async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "base-"));
        const cwd = process.cwd();
        try {
            // a snapshot exists, so the hash would be computed with the project sdk
            fs.mkdirSync(path.join(dir, ".cartesi", "image"), {
                recursive: true,
            });
            fs.writeFileSync(
                path.join(dir, "cartesi.toml"),
                '[drives.root]\nbuilder = "invalid"\n',
            );
            process.chdir(dir);

            await expect(getMachineHash()).rejects.toThrowError(
                new InvalidBuilderError("invalid"),
            );
        } finally {
            process.chdir(cwd);
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
});

describe("parseAddress", () => {
    const checksummed = "0xC9d131a9bE0442D9cfc328c95De36C8988203172";

    it("should take a checksummed address", () => {
        expect(parseAddress(checksummed)).toBe(checksummed);
    });

    it("should checksum an all-lowercase address", () => {
        expect(parseAddress(checksummed.toLowerCase())).toBe(checksummed);
    });

    it("should refuse an address with a wrong checksum", () => {
        expect(() =>
            parseAddress("0xc9d131a9bE0442D9cfc328c95De36C8988203172"),
        ).toThrow(
            "Not a valid address, expected a checksummed or all-lowercase one.",
        );
    });

    it("should refuse an address without 0x, or a digit short", () => {
        expect(() => parseAddress(checksummed.slice(2))).toThrow(
            "Not a valid address",
        );
        expect(() => parseAddress(checksummed.slice(0, -1))).toThrow(
            "Not a valid address",
        );
    });

    it("should refuse a name", () => {
        expect(() => parseAddress("bob")).toThrow("Not a valid address");
    });

    it("should refuse an empty value", () => {
        expect(() => parseAddress("")).toThrow("Not a valid address");
    });
});

describe("parseHex", () => {
    it("should take whole bytes", () => {
        expect(parseHex("0x")).toBe("0x");
        expect(parseHex("0x68656c6c6f")).toBe("0x68656c6c6f");
    });

    it("should refuse what isn't hex, or isn't whole bytes", () => {
        for (const value of ["hello", "68656c6c6f", "0xZZ", "0x1", "0xabc"]) {
            expect(() => parseHex(value)).toThrow(
                "Not valid hex, expected 0x followed by an even number of hex digits.",
            );
        }
    });
});

describe("parseBigint", () => {
    it("should take a decimal or hex integer", () => {
        expect(parseBigint("0")).toBe(0n);
        expect(parseBigint(" 42 ")).toBe(42n);
        expect(parseBigint("0x10")).toBe(16n);
    });

    it("should refuse a fraction, a sign or an empty value", () => {
        for (const value of ["1.5", "-1", "", "  ", "1e3", "abc"]) {
            expect(() => parseBigint(value)).toThrow(
                "Not a non-negative integer.",
            );
        }
    });
});

describe("parseBigintList", () => {
    it("should take a list of integers", () => {
        expect(parseBigintList("1, 2,3")).toEqual([1n, 2n, 3n]);
    });

    // BigInt("") is 0n, which deposited token ID 0
    it("should refuse an empty item", () => {
        expect(() => parseBigintList("1,,2")).toThrow("Item 2 is empty.");
        expect(() => parseBigintList("1,2,")).toThrow("Item 3 is empty.");
    });

    it("should refuse an item that isn't an integer", () => {
        expect(() => parseBigintList("1,1.5")).toThrow(
            "Item 2 is not a non-negative integer.",
        );
    });
});

describe("isInteger", () => {
    it("should take decimal and hex integers", () => {
        expect(isInteger("42")).toBe(true);
        expect(isInteger(" 0x2a ")).toBe(true);
    });

    // BigInt("") is 0n
    it("should refuse an empty text, a fraction or an exponent", () => {
        for (const value of ["", " ", "1.5", "1e3", "abc"]) {
            expect(isInteger(value)).toBe(false);
        }
    });

    it("should take a sign only when signed, and only in decimal", () => {
        expect(isInteger("-1")).toBe(false);
        expect(isInteger("-1", { signed: true })).toBe(true);
        expect(isInteger("-0x1", { signed: true })).toBe(false);
    });
});

describe("toAddress", () => {
    const checksummed = "0xC9d131a9bE0442D9cfc328c95De36C8988203172";

    it("should checksum a valid address", () => {
        expect(toAddress(checksummed.toLowerCase(), "token")).toBe(checksummed);
    });

    it("should name what the address is for, and the value, when refusing it", () => {
        expect(() =>
            toAddress("0xc9d131a9bE0442D9cfc328c95De36C8988203172", "token"),
        ).toThrow(
            "Invalid token: 0xc9d131a9bE0442D9cfc328c95De36C8988203172 is not a valid address, expected a checksummed or all-lowercase one",
        );
        expect(() => toAddress("", "sender")).toThrow("Invalid sender");
    });
});
