import { Command } from "@commander-js/extra-typings";
import { depositErc20, readErc20Token } from "../../api/deposit/erc20.js";
import { getProjectName, parseAddress, parseHex } from "../../base.js";
import { testFungibleTokenAddress } from "../../contracts.js";
import {
    bigintInput,
    getInputApplicationAddress,
    getTokenAddress,
} from "../../prompts.js";
import { connect, getDefaultSender } from "../../wallet.js";
import type { DepositCommandOpts } from "../deposit.js";
import { reportDepositError } from "./error.js";

export const createErc20Command = () => {
    return new Command<[], Record<string, never>, DepositCommandOpts>("erc20")
        .description("Deposit ERC-20 to the application")
        .configureHelp({ showGlobalOptions: true })
        .argument("[amount]", "amount to send")
        .option("--token <address>", "token address", parseAddress)
        .option("--exec-layer-data <hex>", "exec layer data", parseHex, "0x")
        .action(async (amountStr, options, command) => {
            const { from } = command.optsWithGlobals();

            const projectName = getProjectName(command.optsWithGlobals());

            // connect to anvil
            const client = await connect(command.optsWithGlobals());

            // the input sender, impersonated
            const account = from ?? (await getDefaultSender(client));

            const tokenAddress = await getTokenAddress(
                options.token,
                testFungibleTokenAddress,
            );
            const token = await readErc20Token(client, tokenAddress);

            // get dapp address from local node, or ask
            const application = await getInputApplicationAddress({
                ...command.optsWithGlobals(),
                projectName,
            });

            const { decimals, symbol } = token;
            const amount = amountStr
                ? amountStr
                : await bigintInput({
                      message: `Amount (${symbol})`,
                      decimals,
                  });

            const { execLayerData } = options;

            try {
                await depositErc20({
                    amount,
                    application,
                    client,
                    execLayerData,
                    from: account,
                    progress: "default",
                    projectName,
                    token: token.address,
                });
            } catch (e: unknown) {
                reportDepositError(e);
            }
        });
};
