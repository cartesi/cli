import { describe, expect, it } from "bun:test";
import { parseEther } from "viem";
import {
    DepositError,
    InsufficientBalanceError,
    InvalidAmountError,
    parseAmount,
    TokenNotFoundError,
} from "../../../src/api/deposit/index.js";
import { erc1155Shortfall } from "../../../src/api/deposit/shortfall.js";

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

    describe("erc1155Shortfall", () => {
        it("should be nothing when the balances cover the amounts", () => {
            expect(
                erc1155Shortfall(
                    [1n, 2n],
                    [5n, 6n],
                    new Map([
                        [1n, 5n],
                        [2n, 9n],
                    ]),
                ),
            ).toEqual({ tokenIds: [], amounts: [] });
        });

        it("should be what each token lacks", () => {
            expect(
                erc1155Shortfall([1n, 2n], [5n, 6n], new Map([[1n, 2n]])),
            ).toEqual({ tokenIds: [1n, 2n], amounts: [3n, 6n] });
        });

        it("should sum the amounts of a token that appears twice", () => {
            expect(
                erc1155Shortfall(
                    [1n, 2n, 1n],
                    [5n, 1n, 4n],
                    new Map([
                        [1n, 6n],
                        [2n, 1n],
                    ]),
                ),
            ).toEqual({ tokenIds: [1n], amounts: [3n] });
        });
    });
});
