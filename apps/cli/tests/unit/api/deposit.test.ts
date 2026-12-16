import { describe, expect, it } from "bun:test";
import { parseEther } from "viem";
import {
    DepositError,
    depositErc20,
    depositErc721,
    depositErc1155,
    depositErc1155Batch,
    depositEther,
    InsufficientBalanceError,
    InvalidAmountError,
    parseAmount,
    TokenNotFoundError,
} from "../../../src/api/deposit/index.js";
import type { DevnetClient } from "../../../src/wallet.js";

describe("api/deposit", () => {
    describe("parseAmount", () => {
        it("should take a bigint as base units", () => {
            expect(parseAmount(42n, 18)).toBe(42n);
            expect(parseAmount(0n, 6)).toBe(0n);
        });

        it("should take a string as display units", () => {
            expect(parseAmount("1.5", 18)).toBe(parseEther("1.5"));
            expect(parseAmount("2", 6)).toBe(2_000_000n);
        });

        it("should take a string as an integer when there are no decimals", () => {
            expect(parseAmount("42", 0)).toBe(42n);
        });

        // parseUnits rounds, which turned token ID "1.5" into 2
        it("should refuse a fraction when there are no decimals", () => {
            expect(() => parseAmount("1.5", 0)).toThrow(
                new InvalidAmountError("1.5 is not a whole number"),
            );
            expect(() => parseAmount("0.4", 0)).toThrow(
                "is not a whole number",
            );
        });

        it("should refuse more decimals than the asset has", () => {
            expect(() => parseAmount("1.123", 2)).toThrow(
                new InvalidAmountError("1.123 has more than 2 decimals"),
            );
        });

        it("should ignore trailing zeros of the fraction", () => {
            expect(parseAmount("2.0", 0)).toBe(2n);
            expect(parseAmount("1.120", 2)).toBe(112n);
        });

        it("should refuse a string that isn't a number", () => {
            for (const amount of ["abc", "", "1e3"]) {
                expect(() => parseAmount(amount, 18)).toThrow(
                    new InvalidAmountError(`${amount} is not a number`),
                );
            }
        });

        it("should refuse a negative amount", () => {
            expect(() => parseAmount("-1", 18)).toThrow(
                new InvalidAmountError("-1 is negative"),
            );
            expect(() => parseAmount("-1", 0)).toThrow(
                new InvalidAmountError("-1 is negative"),
            );
            expect(() => parseAmount(-1n, 18)).toThrow(
                new InvalidAmountError("-1 is negative"),
            );
        });
    });

    describe("errors", () => {
        it("should all be deposit errors", () => {
            expect(new InsufficientBalanceError()).toBeInstanceOf(DepositError);
            expect(new InvalidAmountError("too small")).toBeInstanceOf(
                DepositError,
            );
            expect(new TokenNotFoundError("no token")).toBeInstanceOf(
                DepositError,
            );
        });

        it("should have a default message for an insufficient balance", () => {
            expect(new InsufficientBalanceError().message).toBe(
                "Insufficient balance",
            );
            expect(
                new InsufficientBalanceError(
                    "Insufficient balance for token ID 1",
                ).message,
            ).toBe("Insufficient balance for token ID 1");
        });
    });

    describe("a malformed token", () => {
        const client = new Proxy({} as DevnetClient, {
            get: () => () => {
                throw new Error("unexpected request");
            },
        });
        const application = "0x1111111111111111111111111111111111111111";
        const from = "0x2222222222222222222222222222222222222222";
        const deposits = {
            erc20: (token: `0x${string}`) =>
                depositErc20({ amount: 1n, application, client, from, token }),
            erc721: (token: `0x${string}`) =>
                depositErc721({
                    application,
                    client,
                    from,
                    token,
                    tokenId: 1n,
                }),
            erc1155: (token: `0x${string}`) =>
                depositErc1155({
                    amount: 1n,
                    application,
                    client,
                    from,
                    token,
                    tokenId: 1n,
                }),
            erc1155Batch: (token: `0x${string}`) =>
                depositErc1155Batch({
                    amounts: [1n],
                    application,
                    client,
                    from,
                    token,
                    tokenIds: [1n],
                }),
        };

        for (const [name, deposit] of Object.entries(deposits)) {
            it(`should be refused by ${name} before any request`, async () => {
                const miscased = "0xc9d131a9bE0442D9cfc328c95De36C8988203172";
                expect(deposit(miscased)).rejects.toThrow(
                    `Invalid token: ${miscased} is not a valid address`,
                );
                expect(deposit("" as `0x${string}`)).rejects.toThrow(
                    "Invalid token:  is not a valid address",
                );
            });
        }
    });

    describe("malformed layer data", () => {
        const client = new Proxy({} as DevnetClient, {
            get: () => () => {
                throw new Error("unexpected request");
            },
        });
        const application = "0x1111111111111111111111111111111111111111";
        const from = "0x2222222222222222222222222222222222222222";
        const options = { application, client, from } as const;

        it("should refuse exec layer data that isn't whole bytes, before any request", async () => {
            expect(
                depositEther({ ...options, amount: 1n, execLayerData: "0x1" }),
            ).rejects.toThrow(
                "execLayerData must have an even number of hex digits",
            );
            expect(
                depositErc20({
                    ...options,
                    amount: 1n,
                    execLayerData: "hello" as `0x${string}`,
                }),
            ).rejects.toThrow("execLayerData must start with 0x");
        });

        it("should refuse base layer data that isn't whole bytes, before any request", async () => {
            expect(
                depositErc721({
                    ...options,
                    baseLayerData: "0xabc",
                    tokenId: 1n,
                }),
            ).rejects.toThrow(
                "baseLayerData must have an even number of hex digits",
            );
            expect(
                depositErc1155({
                    ...options,
                    amount: 1n,
                    baseLayerData: "0xZZ",
                    tokenId: 1n,
                }),
            ).rejects.toThrow(
                "baseLayerData must hold only hex digits after 0x",
            );
            expect(
                depositErc1155Batch({
                    ...options,
                    amounts: [1n],
                    baseLayerData: "0x1",
                    tokenIds: [1n],
                }),
            ).rejects.toThrow(
                "baseLayerData must have an even number of hex digits",
            );
        });
    });
});
