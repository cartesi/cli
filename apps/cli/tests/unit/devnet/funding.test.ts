import { describe, expect, it } from "bun:test";
import type { Address } from "viem";
import { DEVNET_FUNDING } from "../../../src/devnet/constants";
import {
    fundDevnetAccounts,
    GAS_RESERVE,
    topUpDevnetAccount,
} from "../../../src/devnet/funding";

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

describe("topUpDevnetAccount", () => {
    const address: Address = "0x0000000000000000000000000000000000000001";
    const ether = 10n ** 18n;
    const fakeClient = (balance: bigint) => {
        const calls: { address: Address; value: bigint }[] = [];
        return {
            calls,
            getBalance: async () => balance,
            setBalance: async (args: { address: Address; value: bigint }) => {
                calls.push(args);
            },
        };
    };

    it("should keep a gas reserve of 1 ETH", () => {
        expect(GAS_RESERVE).toBe(ether);
    });

    it("should leave an account with the value and the gas reserve", async () => {
        const client = fakeClient(5n * ether);
        expect(await topUpDevnetAccount(client, address, 4n * ether)).toBe(
            false,
        );
        expect(client.calls).toEqual([]);
    });

    it("should add the devnet funding to an account short of gas", async () => {
        const client = fakeClient(ether / 2n);
        expect(await topUpDevnetAccount(client, address)).toBe(true);
        expect(client.calls).toEqual([
            { address, value: ether / 2n + DEVNET_FUNDING },
        ]);
    });

    it("should add the value when it is larger than the devnet funding", async () => {
        const value = 2n * DEVNET_FUNDING;
        const client = fakeClient(ether);
        expect(await topUpDevnetAccount(client, address, value)).toBe(true);
        expect(client.calls).toEqual([{ address, value: ether + value }]);
    });
});
