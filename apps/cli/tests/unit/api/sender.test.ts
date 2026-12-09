import { describe, expect, it } from "bun:test";
import type { Address } from "viem";
import { prepareSender } from "../../../src/api/sender.js";
import { getDevnetAccount } from "../../../src/devnet/accounts.js";
import { DEVNET_FUNDING } from "../../../src/devnet/constants.js";
import type { DevnetClient } from "../../../src/wallet.js";

const cliSender = getDevnetAccount(40).address;
// devnet account 8, which the RPC signs for
const other: Address = "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f";

const fakeClient = (setBalance = async (_: unknown) => {}) => {
    const calls: unknown[] = [];
    const client = {
        getBalance: async () => 0n,
        setBalance: async (args: unknown) => {
            calls.push(args);
            await setBalance(args);
        },
    } as unknown as DevnetClient;
    return { calls, client };
};

describe("api/sender", () => {
    describe("prepareSender", () => {
        it("should sign for devnet account 40 and top it up", async () => {
            const { calls, client } = fakeClient();
            const sender = await prepareSender({ client, from: cliSender }, 5n);
            expect(sender.cliSender).toBe(true);
            expect(sender.account).toMatchObject({
                address: cliSender,
                type: "local",
            });
            expect(calls).toEqual([
                { address: cliSender, value: DEVNET_FUNDING },
            ]);
        });

        it("should leave any other sender for the RPC to sign, as it is", async () => {
            const { calls, client } = fakeClient();
            expect(await prepareSender({ client, from: other })).toEqual({
                account: other,
                cliSender: false,
            });
            expect(calls).toEqual([]);
        });

        it("should point to --from on an RPC that can't set balances", async () => {
            const { client } = fakeClient(async () => {
                throw new Error("method not found");
            });
            await expect(
                prepareSender({ client, from: cliSender }),
            ).rejects.toThrow(
                "Unable to fund devnet account 40, the default sender, on this RPC; pass --from to send from an account of your own",
            );
        });
    });
});
