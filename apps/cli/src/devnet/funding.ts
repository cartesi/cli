import type { Address } from "viem";
import { DEVNET_FUNDING } from "./constants.js";

/** The chain call funding makes, so it can run against a fake client in tests. */
export type FundingClient = {
    setBalance: (args: { address: Address; value: bigint }) => Promise<void>;
};

/** The chain calls a top-up makes. */
export type TopUpClient = FundingClient & {
    getBalance: (args: { address: Address }) => Promise<bigint>;
};

/** What an account keeps for gas on top of the value it sends, below which it is topped up. */
export const GAS_RESERVE = 10n ** 18n;

/**
 * Gives each account {@link DEVNET_FUNDING}. The balance is set, not added to, so
 * repeating it changes nothing. Only for accounts the CLI owns: on any other account it
 * would overwrite the developer's balance.
 */
export const fundDevnetAccounts = async (
    client: FundingClient,
    addresses: readonly Address[],
): Promise<void> => {
    await Promise.all(
        addresses.map((address) =>
            client.setBalance({ address, value: DEVNET_FUNDING }),
        ),
    );
};

/**
 * Tops up an account of the CLI that is about to send `value`: when it holds less than
 * `value` plus {@link GAS_RESERVE}, it gets {@link DEVNET_FUNDING} more, or `value` more if
 * that is larger. Only for accounts the CLI owns.
 * @returns whether the account was topped up
 */
export const topUpDevnetAccount = async (
    client: TopUpClient,
    address: Address,
    value = 0n,
): Promise<boolean> => {
    const balance = await client.getBalance({ address });
    if (balance >= value + GAS_RESERVE) {
        return false;
    }
    const topUp = value > DEVNET_FUNDING ? value : DEVNET_FUNDING;
    await client.setBalance({ address, value: balance + topUp });
    return true;
};
