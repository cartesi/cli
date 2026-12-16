import { Command } from "@commander-js/extra-typings";
import { depositErc721, readErc721Token } from "../../api/deposit/erc721.js";
import {
    getProjectName,
    parseAddress,
    parseBigint,
    parseHex,
} from "../../base.js";
import { testNonFungibleTokenAddress } from "../../contracts.js";
import {
    bigintInput,
    getInputApplicationAddress,
    getTokenAddress,
} from "../../prompts.js";
import { connect, getDefaultSender } from "../../wallet.js";
import type { DepositCommandOpts } from "../deposit.js";
import { reportDepositError } from "./error.js";

export const createErc721Command = () => {
    return new Command<[], Record<string, never>, DepositCommandOpts>("erc721")
        .description("Deposit ERC-721 to the application")
        .configureHelp({ showGlobalOptions: true })
        .argument("[token-id]", "token ID", parseBigint)
        .option("--token <address>", "token address", parseAddress)
        .option("--base-layer-data <hex>", "base layer data", parseHex, "0x")
        .option("--exec-layer-data <hex>", "exec layer data", parseHex, "0x")
        .action(async (tokenIdArg, options, command) => {
            const { from } = command.optsWithGlobals();

            const tokenId =
                tokenIdArg ??
                (await bigintInput({ decimals: 0, message: "Token ID" }));

            const projectName = getProjectName(command.optsWithGlobals());

            // connect to anvil
            const client = await connect(command.optsWithGlobals());

            // the input sender, impersonated
            const account = from ?? (await getDefaultSender(client));

            // read the token before asking for the application, so a wrong
            // token address fails before the prompt
            const token = await readErc721Token(
                client,
                await getTokenAddress(
                    options.token,
                    testNonFungibleTokenAddress,
                ),
            );

            // get dapp address from local node, or ask
            const application = await getInputApplicationAddress({
                ...command.optsWithGlobals(),
                projectName,
            });

            const { baseLayerData, execLayerData } = options;

            try {
                await depositErc721({
                    application,
                    baseLayerData,
                    client,
                    execLayerData,
                    from: account,
                    progress: "default",
                    projectName,
                    token: token.address,
                    tokenId,
                });
            } catch (e: unknown) {
                reportDepositError(e);
            }
        });
};
