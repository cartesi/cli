import chalk from "chalk";
import {
    type Account,
    type Address,
    getAddress,
    type Hash,
    isAddressEqual,
} from "viem";
import {
    erc1155BatchPortalAbi,
    erc1155BatchPortalAddress,
    erc1155SinglePortalAbi,
    erc1155SinglePortalAddress,
    testMultiTokenAbi,
    testMultiTokenAddress,
} from "../../contracts.js";
import type { DevnetClient } from "../../wallet.js";
import { resolveConnection } from "../connection.js";
import { prepareSender } from "../sender.js";
import {
    type Amount,
    type DepositResult,
    InsufficientBalanceError,
    InvalidAmountError,
    parseAmount,
    type PortalDepositOptions,
} from "./common.js";
import { applicationLabel, depositSpinner } from "./progress.js";
import { erc1155Shortfall } from "./shortfall.js";

export type DepositErc1155Options = PortalDepositOptions & {
    /** ID of the token to deposit. */
    tokenId: Amount;

    /** Number of units of the token to deposit. */
    amount: Amount;

    /**
     * Address of the ERC-1155 token contract.
     * @default the test multi token deployed to the devnet
     */
    token?: Address;
};

export type DepositErc1155Result = DepositResult & {
    /** ID of the token deposited. */
    tokenId: bigint;

    /** Number of units deposited. */
    amount: bigint;

    /** Address of the token contract. */
    token: Address;
};

export type DepositErc1155BatchOptions = PortalDepositOptions & {
    /** IDs of the tokens to deposit. */
    tokenIds: Amount[];

    /** Number of units of each token to deposit, in the same order. */
    amounts: Amount[];

    /**
     * Address of the ERC-1155 token contract.
     * @default the test multi token deployed to the devnet
     */
    token?: Address;
};

export type DepositErc1155BatchResult = DepositResult & {
    /** IDs of the tokens deposited. */
    tokenIds: bigint[];

    /** Number of units deposited of each token, in the same order. */
    amounts: bigint[];

    /** Address of the token contract. */
    token: Address;
};

/**
 * Deposit units of a single ERC-1155 token to an application running on a local
 * environment. The portal is approved to transfer the tokens, if it is not
 * already.
 * @param options deposit options
 * @returns the deposit made, and the transaction that made it
 */
export const depositErc1155 = async (
    options: DepositErc1155Options,
): Promise<DepositErc1155Result> => {
    const {
        baseLayerData = "0x",
        execLayerData = "0x",
        token: tokenAddress = testMultiTokenAddress,
    } = options;
    const token = getAddress(tokenAddress);
    const connection = await resolveConnection(options);
    const { application, client, from } = connection;
    const { account, cliSender } = await prepareSender(connection);

    const tokenId = parseAmount(options.tokenId, 0);
    const amount = parseAmount(options.amount, 0);

    // ensure amount is positive
    if (amount <= 0n) {
        throw new InvalidAmountError(
            "Amount of tokens to be deposited, must be greater than zero.",
        );
    }

    const progress = depositSpinner(options);

    // check balance, minting what the CLI's sender lacks of the test token
    await ensureBalances({
        account,
        amounts: [amount],
        cliSender,
        client,
        from,
        batch: false,
        progress,
        token,
        tokenIds: [tokenId],
    });

    // approve the portal, if needed
    const approvalTransactionHash = await approvePortal({
        account,
        client,
        from,
        portal: erc1155SinglePortalAddress,
        progress,
        token,
    });

    // simulate deposit call
    const { request } = await client.simulateContract({
        abi: erc1155SinglePortalAbi,
        account,
        address: erc1155SinglePortalAddress,
        functionName: "depositSingleErc1155Token",
        args: [
            token,
            application,
            tokenId,
            amount,
            baseLayerData,
            execLayerData,
        ],
    });

    // for messages
    const amountLabel = `${chalk.cyan(amount)} units of token id ${tokenId}`;

    // send deposit
    progress.start(
        `Depositing ${amountLabel} to ${applicationLabel(application)}...`,
    );
    const transactionHash = await client.writeContract(request);
    await client.waitForTransactionReceipt({ hash: transactionHash });
    progress.succeed(
        `Deposited ${amountLabel} to ${applicationLabel(application)}`,
    );

    return {
        amount,
        application,
        approvalTransactionHash,
        from,
        token,
        tokenId,
        transactionHash,
    };
};

/**
 * Deposit units of several ERC-1155 tokens to an application running on a local
 * environment, in a single transaction. The portal is approved to transfer the
 * tokens, if it is not already.
 * @param options deposit options
 * @returns the deposit made, and the transaction that made it
 */
export const depositErc1155Batch = async (
    options: DepositErc1155BatchOptions,
): Promise<DepositErc1155BatchResult> => {
    const {
        baseLayerData = "0x",
        execLayerData = "0x",
        token: tokenAddress = testMultiTokenAddress,
    } = options;
    const token = getAddress(tokenAddress);
    const connection = await resolveConnection(options);
    const { application, client, from } = connection;
    const { account, cliSender } = await prepareSender(connection);

    const tokenIds = options.tokenIds.map((tokenId) => parseAmount(tokenId, 0));
    const amounts = options.amounts.map((amount) => parseAmount(amount, 0));

    if (tokenIds.length !== amounts.length) {
        throw new InvalidAmountError(
            "Token IDs and amounts must have the same length.",
        );
    }

    for (const [index, amount] of amounts.entries()) {
        if (amount <= 0n) {
            throw new InvalidAmountError(
                `Amount of token Id: ${tokenIds[index]} to be deposited, must be greater than zero.`,
            );
        }
    }

    const progress = depositSpinner(options);

    // check balances, minting what the CLI's sender lacks of the test token
    await ensureBalances({
        account,
        amounts,
        cliSender,
        client,
        from,
        batch: true,
        progress,
        token,
        tokenIds,
    });

    // approve the portal, if needed
    const approvalTransactionHash = await approvePortal({
        account,
        client,
        from,
        portal: erc1155BatchPortalAddress,
        progress,
        token,
    });

    // simulate batch deposit call
    const { request } = await client.simulateContract({
        abi: erc1155BatchPortalAbi,
        account,
        address: erc1155BatchPortalAddress,
        functionName: "depositBatchErc1155Token",
        args: [
            token,
            application,
            tokenIds,
            amounts,
            baseLayerData,
            execLayerData,
        ],
    });

    // for messages
    const amountLabel = tokenIds
        .map(
            (tokenId, index) =>
                `${chalk.cyan(amounts[index])} units of token id ${tokenId}`,
        )
        .join(", ");

    // send deposit
    progress.start(`Depositing tokens to ${applicationLabel(application)}...`);
    const transactionHash = await client.writeContract(request);
    await client.waitForTransactionReceipt({ hash: transactionHash });
    progress.succeed(
        `Deposited ${amountLabel} to ${applicationLabel(application)}`,
    );

    return {
        amounts,
        application,
        approvalTransactionHash,
        from,
        token,
        tokenIds,
        transactionHash,
    };
};

/**
 * Approve a portal to transfer the tokens of the sender, if it is not approved
 * already.
 * @returns the hash of the approval transaction, if one was necessary
 */
const approvePortal = async (options: {
    account: Account | Address;
    client: DevnetClient;
    from: Address;
    portal: Address;
    progress: ReturnType<typeof depositSpinner>;
    token: Address;
}): Promise<Hash | undefined> => {
    const { account, client, from, portal, progress, token } = options;

    const isApproved = await client.readContract({
        abi: testMultiTokenAbi,
        address: token,
        functionName: "isApprovedForAll",
        args: [from, portal],
    });

    if (isApproved) {
        return undefined;
    }

    progress.start(`Approving ERC1155Portal...`);
    const { request } = await client.simulateContract({
        abi: testMultiTokenAbi,
        account,
        address: token,
        functionName: "setApprovalForAll",
        args: [portal, true],
    });
    const hash = await client.writeContract(request);
    await client.waitForTransactionReceipt({ hash });
    progress.succeed(`Approved ERC1155Portal`);
    return hash;
};

/**
 * Check the sender holds the units it deposits. The CLI's sender mints what it lacks of
 * the test token, in one transaction; any other sender fails.
 * @throws {InsufficientBalanceError} when another sender lacks units
 */
const ensureBalances = async (options: {
    account: Account | Address;
    amounts: readonly bigint[];
    /** whether the deposit is a batch, whose error names the token id */
    batch: boolean;
    cliSender: boolean;
    client: DevnetClient;
    from: Address;
    progress: ReturnType<typeof depositSpinner>;
    token: Address;
    tokenIds: readonly bigint[];
}): Promise<void> => {
    const { account, amounts, cliSender, client, from, progress, token } =
        options;
    const balances = new Map<bigint, bigint>();
    for (const tokenId of new Set(options.tokenIds)) {
        balances.set(
            tokenId,
            await client.readContract({
                abi: testMultiTokenAbi,
                address: token,
                functionName: "balanceOf",
                args: [from, tokenId],
            }),
        );
    }
    const shortfall = erc1155Shortfall(options.tokenIds, amounts, balances);
    const [missingId] = shortfall.tokenIds;
    if (missingId === undefined) {
        return;
    }
    if (!cliSender || !isAddressEqual(token, testMultiTokenAddress)) {
        throw new InsufficientBalanceError(
            options.batch
                ? `Insufficient balance for token ID ${missingId}`
                : undefined,
        );
    }

    const label = shortfall.tokenIds
        .map(
            (tokenId, index) =>
                `${chalk.cyan(shortfall.amounts[index])} units of token id ${tokenId}`,
        )
        .join(", ");
    progress.start(`Minting ${label}...`);
    const { request } = await client.simulateContract({
        abi: testMultiTokenAbi,
        account,
        address: token,
        functionName: "mintBatch",
        args: [shortfall.tokenIds, shortfall.amounts],
    });
    await client.waitForTransactionReceipt({
        hash: await client.writeContract(request),
    });
    progress.succeed(`Minted ${label}`);
};
