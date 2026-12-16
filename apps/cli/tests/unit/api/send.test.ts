import { describe, expect, it } from "bun:test";
import { encodeAbiParameters, parseAbiParameters, stringToHex } from "viem";
import { encodeInput, send } from "../../../src/api/send.js";

describe("api/send", () => {
    describe("encodeInput", () => {
        it("should return undefined for an empty input", async () => {
            expect(await encodeInput(undefined, {})).toBeUndefined();
            expect(await encodeInput("", {})).toBeUndefined();
        });

        it("should assume hex when the input starts with 0x", async () => {
            expect(await encodeInput("0xdeadbeef", {})).toBe("0xdeadbeef");
        });

        it("should encode as an UTF-8 string by default", async () => {
            expect(await encodeInput("hello", {})).toBe(stringToHex("hello"));
        });

        it("should encode as an UTF-8 string when requested", async () => {
            expect(
                await encodeInput("0xdeadbeef", { encoding: "string" }),
            ).toBe(stringToHex("0xdeadbeef"));
        });

        it("should validate a hex encoded input", async () => {
            expect(
                encodeInput("deadbeef", { encoding: "hex" }),
            ).rejects.toThrow("input encoded as hex must start with 0x");
        });

        // viem would pad an odd number of digits, so 0x1 would land as 0x10
        it("should refuse hex with an odd number of digits", async () => {
            expect(encodeInput("0x1", {})).rejects.toThrow(
                "must have an even number of hex digits",
            );
            expect(encodeInput("0xabc", { encoding: "hex" })).rejects.toThrow(
                "must have an even number of hex digits",
            );
        });

        // the documentation says an input starting with 0x is hex, so it is
        // never sent as text
        it("should refuse an input starting with 0x that isn't hex", async () => {
            expect(encodeInput("0xZZ", {})).rejects.toThrow(
                "must hold only hex digits after 0x",
            );
            expect(encodeInput("0x01 ", {})).rejects.toThrow(
                "must hold only hex digits after 0x",
            );
            expect(encodeInput("0xZZ", { encoding: "hex" })).rejects.toThrow(
                "must hold only hex digits after 0x",
            );
        });

        it("should take empty hex", async () => {
            expect(await encodeInput("0x", { encoding: "hex" })).toBe("0x");
        });

        it("should still send text starting with 0x as a string when asked", async () => {
            expect(await encodeInput("0x1", { encoding: "string" })).toBe(
                stringToHex("0x1"),
            );
        });

        it("should refuse abi bytes with an odd number of digits", async () => {
            expect(
                encodeInput("0x1", { abiParams: "bytes", encoding: "abi" }),
            ).rejects.toThrow(
                "bytes value must have an even number of hex digits",
            );
            expect(
                encodeInput("0x1", {
                    abiParams: "bytes",
                    encoding: "abi-packed",
                }),
            ).rejects.toThrow(
                "bytes value must have an even number of hex digits",
            );
        });

        // BigInt reads an empty item as 0, so "1,,2" was encoded as 1, 0, 2
        it("should refuse an empty or malformed abi integer", async () => {
            for (const input of ["1,,2", "1, ,2", "1,1.5,2", "1,1e3,2"]) {
                expect(
                    encodeInput(input, {
                        abiParams: "uint256,uint256,uint256",
                        encoding: "abi",
                    }),
                ).rejects.toThrow("Invalid uint256 value");
            }
            expect(
                encodeInput("-0x1", { abiParams: "int8", encoding: "abi" }),
            ).rejects.toThrow("Invalid int8 value: -0x1");
        });

        it("should take a negative value only for a signed abi integer", async () => {
            expect(
                await encodeInput("-1", {
                    abiParams: "int256",
                    encoding: "abi",
                }),
            ).toBe(encodeAbiParameters(parseAbiParameters("int256"), [-1n]));
            expect(
                await encodeInput(" 0x10", {
                    abiParams: "uint256",
                    encoding: "abi",
                }),
            ).toBe(encodeAbiParameters(parseAbiParameters("uint256"), [16n]));
        });

        it("should encode abi parameters", async () => {
            const abiParams = "address,uint256,bool,string";
            const encoded = await encodeInput(
                "0x1111111111111111111111111111111111111111,42,true,hello",
                { abiParams, encoding: "abi" },
            );
            expect(encoded).toBe(
                encodeAbiParameters(parseAbiParameters(abiParams), [
                    "0x1111111111111111111111111111111111111111",
                    42n,
                    true,
                    "hello",
                ]),
            );
        });

        it("should encode packed abi parameters", async () => {
            const encoded = await encodeInput("42,hello", {
                abiParams: "uint256,string",
                encoding: "abi-packed",
            });
            expect(encoded).toBe(
                `0x${42n.toString(16).padStart(64, "0")}${stringToHex("hello").slice(2)}`,
            );
        });

        it("should require abi params for abi encodings", async () => {
            expect(encodeInput("42", { encoding: "abi" })).rejects.toThrow(
                "Undefined input-abi-params",
            );
        });

        it("should validate the number of abi values", async () => {
            expect(
                encodeInput("42", {
                    abiParams: "uint256,string",
                    encoding: "abi",
                }),
            ).rejects.toThrow("Not enough values");

            expect(
                encodeInput("42,hello", {
                    abiParams: "uint256",
                    encoding: "abi",
                }),
            ).rejects.toThrow("Too many values");
        });

        it("should validate abi values", async () => {
            expect(
                encodeInput("nan", { abiParams: "uint256", encoding: "abi" }),
            ).rejects.toThrow("Invalid uint256 value: nan");

            expect(
                encodeInput("yes", { abiParams: "bool", encoding: "abi" }),
            ).rejects.toThrow("Invalid boolean value: yes");

            expect(
                encodeInput("0x00", { abiParams: "address", encoding: "abi" }),
            ).rejects.toThrow("Invalid address value: 0x00");

            expect(
                encodeInput("nothex", { abiParams: "bytes", encoding: "abi" }),
            ).rejects.toThrow("bytes value must start with 0x");
            expect(
                encodeInput("0xzz", { abiParams: "bytes", encoding: "abi" }),
            ).rejects.toThrow("bytes value must hold only hex digits after 0x");
        });
    });

    describe("send", () => {
        // checked before anything is sent, so no environment is needed
        it("should refuse a payload with an odd number of digits", async () => {
            expect(send({ payload: "0x1" })).rejects.toThrow(
                "payload must have an even number of hex digits",
            );
        });
    });
});
