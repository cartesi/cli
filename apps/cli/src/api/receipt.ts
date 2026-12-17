import type { Address, Hash, Hex } from "viem";

/** A transaction was mined, but reverted, so it changed nothing. */
export class TransactionRevertedError extends Error {
    /** Hash of the reverted transaction. */
    readonly transactionHash: Hash;

    constructor(transactionHash: Hash) {
        super(`Transaction ${transactionHash} reverted`);
        this.name = "TransactionRevertedError";
        this.transactionHash = transactionHash;
    }
}

/**
 * A contract an input or deposit goes through has no code on the chain, as on
 * a chain of an earlier generation of the contracts.
 */
export class ContractNotDeployedError extends Error {
    constructor(name: string, address: Address) {
        super(
            `No ${name} at ${address} on this chain. Is it an environment an older CLI started? Rebuild and run the application with this CLI.`,
        );
        this.name = "ContractNotDeployedError";
    }
}

// the parts of a client used here, so the declarations don't depend on its type
type ReceiptClient = {
    waitForTransactionReceipt(args: {
        hash: Hash;
    }): Promise<{ status: "success" | "reverted" }>;
};

type CodeClient = {
    getCode(args: { address: Address }): Promise<Hex | undefined>;
};

// a spinner to mark failed before the error is thrown
type Progress = { fail(): unknown };

/**
 * Throw unless there is a contract at an address.
 * @throws {ContractNotDeployedError} when the address has no code
 */
export const assertDeployed = async (
    client: CodeClient,
    name: string,
    address: Address,
): Promise<void> => {
    const code = await client.getCode({ address });
    if (code === undefined || code === "0x") {
        throw new ContractNotDeployedError(name, address);
    }
};

/**
 * Wait for a transaction, which must succeed. Waiting returns the receipt of a
 * reverted transaction too, without throwing.
 * @throws {TransactionRevertedError} when the transaction reverted
 */
export const waitForSuccess = async (
    client: ReceiptClient,
    hash: Hash,
    progress?: Progress,
) => {
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") {
        progress?.fail();
        throw new TransactionRevertedError(hash);
    }
    return receipt;
};
