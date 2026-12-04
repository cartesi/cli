import { describe, expect, it } from "bun:test";
import type { Address } from "viem";
import { DEVNET_FUNDING } from "../../../src/devnet/constants";
import { fundDevnetAccounts } from "../../../src/devnet/funding";

describe("fundDevnetAccounts", () => {
    it("should be the funding anvil gives its own accounts", () => {
        expect(DEVNET_FUNDING).toBe(10_000n * 10n ** 18n);
    });

    it("should set each balance to the devnet funding", async () => {
        const calls: { address: Address; value: bigint }[] = [];
        const client = {
            setBalance: async (args: { address: Address; value: bigint }) => {
                calls.push(args);
            },
        };
        const a: Address = "0x0000000000000000000000000000000000000001";
        const b: Address = "0x0000000000000000000000000000000000000002";

        await fundDevnetAccounts(client, [a, b]);

        expect(calls).toEqual([
            { address: a, value: DEVNET_FUNDING },
            { address: b, value: DEVNET_FUNDING },
        ]);
    });
});
