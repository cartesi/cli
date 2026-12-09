import chalk from "chalk";
import {
    type Address,
    BaseError,
    ContractFunctionRevertedError,
    erc721Abi,
    getAddress,
    type Hash,
    isAddressEqual,
} from "viem";
import {
    erc721PortalAbi,
    erc721PortalAddress,
    testNonFungibleTokenAbi,
    testNonFungibleTokenAddress,
} from "../../contracts.js";
import type { DevnetClient } from "../../wallet.js";
import { resolveConnection } from "../connection.js";
import { prepareSender } from "../sender.js";
import {
    type Amount,
    type DepositResult,
    InsufficientBalanceError,
    parseAmount,
    type PortalDepositOptions,
    TokenNotFoundError,
} from "./common.js";
import { applicationLabel, depositSpinner } from "./progress.js";

export type Erc721Token = {
    address: Address;
    name: string;
    symbol: string;
};

/**
 * Read the metadata of an ERC-721 token.
 * @param client client connected to the devnet
 * @param address address of the token contract
 * @returns name and symbol of the token
 */
export const readErc721Token = async (
    client: DevnetClient,
    address: Address,
): Promise<Erc721Token> => {
    const args = { abi: erc721Abi, address } as const;
    const symbol = await client.readContract({
        ...args,
        functionName: "symbol",
    });
    const name = await client.readContract({ ...args, functionName: "name" });
    return { address, name, symbol };
};

/**
 * Read the owner of an ERC-721 token.
 * @param abi the token's abi, with the custom error of a missing token, if it has one
 * @returns the owner, or undefined if the token does not exist
 */
const readErc721Owner = async (
    client: DevnetClient,
    abi: typeof erc721Abi | typeof testNonFungibleTokenAbi,
    address: Address,
    tokenId: bigint,
): Promise<Address | undefined> => {
    try {
        return await client.readContract({
            abi,
            address,
            args: [tokenId],
            functionName: "ownerOf",
        });
    } catch (e: unknown) {
        if (e instanceof BaseError) {
            const revertError = e.walk(
                (err) => err instanceof ContractFunctionRevertedError,
            );
            if (
                revertError instanceof ContractFunctionRevertedError &&
                revertError.data?.errorName === "ERC721NonexistentToken"
            ) {
                return undefined;
            }
            throw new Error("Failed to check ownership", { cause: e });
        }
        throw e;
    }
};

export type DepositErc721Options = PortalDepositOptions & {
    /** ID of the token to deposit. */
    tokenId: Amount;

    /**
     * Address of the ERC-721 token contract.
     * @default the test NFT deployed to the devnet
     */
    token?: Address;
};

export type DepositErc721Result = DepositResult & {
    /** ID of the token deposited. */
    tokenId: bigint;

    /** Token deposited. */
    token: Erc721Token;
};

/**
 * Deposit an ERC-721 token to an application running on a local environment.
 * The portal is approved to transfer the token, if it is not already.
 * @param options deposit options
 * @returns the deposit made, and the transaction that made it
 */
export const depositErc721 = async (
    options: DepositErc721Options,
): Promise<DepositErc721Result> => {
    const {
        baseLayerData = "0x",
        execLayerData = "0x",
        token: address = testNonFungibleTokenAddress,
    } = options;
    const connection = await resolveConnection(options);
    const { application, client, from } = connection;
    const { account, cliSender } = await prepareSender(connection);

    const tokenId = parseAmount(options.tokenId, 0);
    const token = await readErc721Token(client, getAddress(address));

    // the test NFT has a different abi, which allows minting
    const testToken = isAddressEqual(
        token.address,
        testNonFungibleTokenAddress,
    );
    const tokenAbi = testToken ? testNonFungibleTokenAbi : erc721Abi;

    // for messages
    const tokenLabel = `${chalk.cyan(tokenId)} ${token.symbol}`;
    const progress = depositSpinner(options);

    // check ownership, minting a missing test token for the CLI's sender
    let currentOwner = await readErc721Owner(
        client,
        tokenAbi,
        token.address,
        tokenId,
    );
    if (currentOwner === undefined) {
        if (!cliSender || !testToken) {
            throw new TokenNotFoundError(`Token ${tokenId} does not exist`);
        }
        progress.start(`Minting ${tokenLabel}...`);
        const { request } = await client.simulateContract({
            abi: testNonFungibleTokenAbi,
            account,
            address: token.address,
            functionName: "mint",
            args: [tokenId],
        });
        await client.waitForTransactionReceipt({
            hash: await client.writeContract(request),
        });
        progress.succeed(`Minted ${tokenLabel}`);
        currentOwner = from;
    }

    if (!isAddressEqual(currentOwner, from)) {
        throw new InsufficientBalanceError();
    }

    // check allowance
    const operator = await client.readContract({
        abi: tokenAbi,
        address: token.address,
        args: [tokenId],
        functionName: "getApproved",
    });

    // approve if needed
    let approvalTransactionHash: Hash | undefined;
    if (operator !== erc721PortalAddress) {
        progress.start(`Approving ${tokenLabel}...`);
        const { request } = await client.simulateContract({
            abi: tokenAbi,
            account,
            address: token.address,
            functionName: "approve",
            args: [erc721PortalAddress, tokenId],
        });
        approvalTransactionHash = await client.writeContract(request);
        await client.waitForTransactionReceipt({
            hash: approvalTransactionHash,
        });
        progress.succeed(`Approved ${tokenLabel}`);
    }

    // simulate deposit call
    const { request } = await client.simulateContract({
        abi: erc721PortalAbi,
        account,
        address: erc721PortalAddress,
        functionName: "depositErc721Token",
        args: [
            token.address,
            application,
            tokenId,
            baseLayerData,
            execLayerData,
        ],
    });

    // send deposit
    progress.start(
        `Depositing ${tokenLabel} to ${applicationLabel(application)}...`,
    );
    const transactionHash = await client.writeContract(request);
    await client.waitForTransactionReceipt({ hash: transactionHash });
    progress.succeed(
        `Deposited ${tokenLabel} to ${applicationLabel(application)}`,
    );

    return {
        application,
        approvalTransactionHash,
        from,
        token,
        tokenId,
        transactionHash,
    };
};
