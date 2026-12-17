import { type Address, type Hash, type Hex, parseUnits } from "viem";
import type { ConnectionOptions } from "../connection.js";
import type { ProgressOptions } from "../types.js";

/** Base class of the errors of a deposit that could not be made. */
export class DepositError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "DepositError";
    }
}

/** The sender does not own enough of the asset being deposited. */
export class InsufficientBalanceError extends DepositError {
    constructor(message = "Insufficient balance") {
        super(message);
        this.name = "InsufficientBalanceError";
    }
}

/** The amount being deposited is not valid. */
export class InvalidAmountError extends DepositError {
    constructor(message: string) {
        super(message);
        this.name = "InvalidAmountError";
    }
}

/** The token being deposited does not exist. */
export class TokenNotFoundError extends DepositError {
    constructor(message: string) {
        super(message);
        this.name = "TokenNotFoundError";
    }
}

/**
 * An amount of an asset, either in its base unit (as a `bigint`), or in its
 * display unit (as a string, like `"1.5"`), converted using the number of
 * decimals of the asset.
 */
export type Amount = bigint | string;

export type DepositOptions = ConnectionOptions &
    ProgressOptions & {
        /**
         * Additional data forwarded to the application.
         * @default "0x"
         */
        execLayerData?: Hex;
    };

export type PortalDepositOptions = DepositOptions & {
    /**
     * Additional data forwarded to the base layer.
     * @default "0x"
     */
    baseLayerData?: Hex;
};

export type DepositResult = {
    /** Address of the application the asset was deposited to. */
    application: Address;

    /** Address of the sender of the deposit. */
    from: Address;

    /** Hash of the deposit transaction. */
    transactionHash: Hash;

    /** Hash of the approval transaction, when an approval was necessary. */
    approvalTransactionHash?: Hash;
};

/**
 * Convert an {@link Amount} to the base unit of the asset. A string with more
 * decimals than the asset has, such as `"1.5"` for a token ID, is refused
 * instead of rounded, so the amount deposited is the one given.
 * @param amount amount in base units, or in display units as a string
 * @param decimals number of decimals of the asset
 * @returns the amount in the base unit of the asset
 * @throws {InvalidAmountError} when the amount isn't a number, is negative, or
 * has more decimals than the asset
 */
export const parseAmount = (amount: Amount, decimals: number): bigint => {
    const value =
        typeof amount === "bigint" ? amount : parseDecimal(amount, decimals);
    if (value < 0n) {
        throw new InvalidAmountError(`${amount} is negative`);
    }
    return value;
};

const parseDecimal = (amount: string, decimals: number): bigint => {
    let value: bigint;
    try {
        value = parseUnits(amount, decimals);
    } catch {
        throw new InvalidAmountError(`${amount} is not a number`);
    }
    // parseUnits rounds extra decimals; trailing zeros don't change the amount
    const fraction = (amount.split(".")[1] ?? "").replace(/0+$/, "");
    if (fraction.length > decimals) {
        throw new InvalidAmountError(
            decimals === 0
                ? `${amount} is not a whole number`
                : `${amount} has more than ${decimals} decimals`,
        );
    }
    return value;
};
