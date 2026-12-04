import type { Address } from "viem";
import { DEVNET_FUNDING } from "./constants.js";

/** The chain call funding makes, so it can run against a fake client in tests. */
export type FundingClient = {
    setBalance: (args: { address: Address; value: bigint }) => Promise<void>;
};

/**
 * Gives each account {@link DEVNET_FUNDING}. The balance is set, not added to, so
 * repeating it changes nothing. Only for accounts the CLI owns: on any other account it
 * would overwrite the developer's balance.
 */
export const fundDevnetAccounts = async (
    client: FundingClient,
    addresses: readonly Address[],
): Promise<void> => {
    for (const address of addresses) {
        await client.setBalance({ address, value: DEVNET_FUNDING });
    }
};
