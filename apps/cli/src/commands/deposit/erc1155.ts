import { Command } from "@commander-js/extra-typings";
import input from "@inquirer/input";
import {
    depositErc1155,
    depositErc1155Batch,
} from "../../api/deposit/erc1155.js";
import {
    getProjectName,
    parseAddress,
    parseBigint,
    parseBigintList,
    parseHex,
} from "../../base.js";
import { testMultiTokenAddress } from "../../contracts.js";
import {
    bigintInput,
    getInputApplicationAddress,
    getTokenAddress,
} from "../../prompts.js";
import { connect, getDefaultSender } from "../../wallet.js";
import type { DepositCommandOpts } from "../deposit.js";
import { reportDepositError } from "./error.js";

export const createErc1155SingleCommand = () => {
    return new Command<[], Record<string, never>, DepositCommandOpts>(
        "erc1155-single",
    )
        .description("Deposits an ERC1155 token to the application")
        .configureHelp({ showGlobalOptions: true })
        .argument("[token-id]", "token ID", parseBigint)
        .argument("[amount]", "amount to send", parseBigint)
        .option("--token <address>", "ERC1155 token address", parseAddress)
        .option("--base-layer-data <hex>", "base layer data", parseHex, "0x")
        .option("--exec-layer-data <hex>", "exec layer data", parseHex, "0x")
        .action(async (tokenIdArg, amountArg, options, command) => {
            const { from } = command.optsWithGlobals();

            // connect to anvil
            const client = await connect(command.optsWithGlobals());

            const token = await getTokenAddress(
                options.token,
                testMultiTokenAddress,
            );

            const tokenId =
                tokenIdArg ??
                (await bigintInput({ decimals: 0, message: "Token ID" }));
            const projectName = getProjectName(command.optsWithGlobals());

            // get dapp address from local node, or ask
            const application = await getInputApplicationAddress({
                ...command.optsWithGlobals(),
                projectName,
            });

            // the input sender, impersonated
            const account = from ?? (await getDefaultSender(client));

            const amount =
                amountArg ??
                (await bigintInput({
                    message: `Amount of token ID ${tokenId}`,
                    decimals: 0,
                }));

            const { baseLayerData, execLayerData } = options;

            try {
                await depositErc1155({
                    amount,
                    application,
                    baseLayerData,
                    client,
                    execLayerData,
                    from: account,
                    progress: "default",
                    projectName,
                    token,
                    tokenId,
                });
            } catch (e: unknown) {
                reportDepositError(e);
            }
        });
};

export const createErc1155BatchCommand = () => {
    return new Command<[], Record<string, never>, DepositCommandOpts>(
        "erc1155-batch",
    )
        .description("Deposits multiple ERC1155 tokens to the application")
        .configureHelp({ showGlobalOptions: true })
        .argument(
            "[token-ids]",
            "token IDs separated by comma",
            parseBigintList,
        )
        .argument("[amounts]", "amounts separated by comma", parseBigintList)
        .option("--token <address>", "ERC1155 token address", parseAddress)
        .option("--base-layer-data <hex>", "base layer data", parseHex, "0x")
        .option("--exec-layer-data <hex>", "exec layer data", parseHex, "0x")
        .action(async (tokenIdsArg, amountsArg, options, command) => {
            const { from } = command.optsWithGlobals();

            // connect to anvil
            const client = await connect(command.optsWithGlobals());

            const token = await getTokenAddress(
                options.token,
                testMultiTokenAddress,
            );

            const tokenIds =
                tokenIdsArg ??
                parseBigintList(
                    await input({ message: "Token IDs (comma separated)" }),
                );

            const amounts =
                amountsArg ??
                parseBigintList(
                    await input({ message: "Amounts (comma separated)" }),
                );

            const projectName = getProjectName(command.optsWithGlobals());

            // get dapp address from local node, or ask
            const application = await getInputApplicationAddress({
                ...command.optsWithGlobals(),
                projectName,
            });

            // the input sender, impersonated
            const account = from ?? (await getDefaultSender(client));

            const { baseLayerData, execLayerData } = options;

            try {
                await depositErc1155Batch({
                    amounts,
                    application,
                    baseLayerData,
                    client,
                    execLayerData,
                    from: account,
                    progress: "default",
                    projectName,
                    token,
                    tokenIds,
                });
            } catch (e: unknown) {
                reportDepositError(e);
            }
        });
};
