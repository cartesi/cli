import { describe, expect, it } from "bun:test";
import { parseEther } from "viem";
import {
    DepositError,
    depositErc20,
    depositErc721,
    depositErc1155,
    depositErc1155Batch,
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
});
