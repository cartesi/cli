import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getMachineHash, parseAddress, toAddress } from "../../src/base.js";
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
