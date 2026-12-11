import { type Account, type Address, isAddressEqual } from "viem";
import { getDevnetSigner } from "../devnet/accounts.js";
import { SENDER_INDEX } from "../devnet/constants.js";
import { topUpDevnetAccount } from "../devnet/funding.js";
import { getDefaultSender } from "../wallet.js";
import type { Connection } from "./connection.js";

/** Who signs the transactions of a connection's sender. */
export type Sender = {
    /**
     * The CLI's own signer for its sender, devnet account 40, or the address of any other
     * sender, for the RPC to sign.
     */
    account: Account | Address;

    /**
     * Whether the sender is the CLI's own, devnet account 40, which it funds with ETH and
     * the devnet test tokens on demand.
     */
    cliSender: boolean;
};

/**
 * Resolve who signs for the sender, and top up the ETH of the CLI's own sender so it can
 * send `value` and pay the gas. Any other sender is left as it is.
 * @param connection the resolved connection
 * @param value the ETH the transaction sends, in wei
 * @throws when the RPC can't set balances, as only a devnet can
 */
export const prepareSender = async (
    connection: Pick<Connection, "client" | "from">,
    value = 0n,
): Promise<Sender> => {
    const { client, from } = connection;
    if (!isAddressEqual(from, getDefaultSender())) {
        return { account: from, cliSender: false };
    }
    try {
        await topUpDevnetAccount(client, from, value);
    } catch (error: unknown) {
        throw new Error(
            `Unable to fund devnet account ${SENDER_INDEX}, the default sender, on this RPC; pass --from to send from an account of your own`,
            { cause: error },
        );
    }
    return { account: getDevnetSigner(SENDER_INDEX), cliSender: true };
};
