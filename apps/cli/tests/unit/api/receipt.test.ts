import { describe, expect, it } from "bun:test";
import { type Address, type Hash, toHex } from "viem";
import {
    assertDeployed,
    ContractNotDeployedError,
    TransactionRevertedError,
    waitForSuccess,
} from "../../../src/api/receipt.js";

const hash: Hash = toHex(1, { size: 32 });
const other: Address = "0x2222222222222222222222222222222222222222";

/** A client whose transaction is mined with the given receipt. */
const clientWith = (receipt: { status: "success" | "reverted" }) => ({
    waitForTransactionReceipt: async () => receipt,
});

/** A spinner that records whether it was marked failed. */
const spinner = () => {
    const progress = { failed: false, fail: () => (progress.failed = true) };
    return progress;
};

describe("waitForSuccess", () => {
    it("should return the receipt of a successful transaction", async () => {
        const receipt = { status: "success" as const };
        expect(await waitForSuccess(clientWith(receipt), hash)).toBe(receipt);
    });

    // viem returns a reverted receipt without throwing
    it("should throw for a reverted transaction, and mark the spinner failed", async () => {
        const progress = spinner();
        await expect(
            waitForSuccess(clientWith({ status: "reverted" }), hash, progress),
        ).rejects.toThrow(new TransactionRevertedError(hash));
        expect(progress.failed).toBe(true);
    });
});

describe("assertDeployed", () => {
    const clientWithCode = (code: `0x${string}` | undefined) => ({
        getCode: async () => code,
    });

    it("should accept an address with code", async () => {
        await assertDeployed(clientWithCode("0x6080"), "EtherPortal", other);
    });

    it("should throw for an address without code", async () => {
        for (const code of ["0x", undefined] as const) {
            expect(
                assertDeployed(clientWithCode(code), "EtherPortal", other),
            ).rejects.toThrow(
                new ContractNotDeployedError("EtherPortal", other),
            );
        }
    });
});
