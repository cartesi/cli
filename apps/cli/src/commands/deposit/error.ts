import ora from "ora";
import { DepositError } from "../../api/deposit/common.js";

/**
 * Report a deposit that could not be made because of the asset, the amount or
 * the balance of the sender, and exit with an error, as nothing was deposited.
 * Any other error is rethrown.
 * @param e error thrown by a deposit
 */
export const reportDepositError = (e: unknown): void => {
    if (e instanceof DepositError) {
        ora().fail(e.message);
        process.exitCode = 1;
        return;
    }
    throw e;
};
