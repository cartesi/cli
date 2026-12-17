import { Command, Option } from "@commander-js/extra-typings";
import ora from "ora";
import { encodeInput, send } from "../api/send.js";
import { getProjectName, parseAddress } from "../base.js";
import { bytesInput, getInputApplicationAddress } from "../prompts.js";
import { connect, getDefaultSender } from "../wallet.js";

export const createSendCommand = () => {
    const command = new Command("send")
        .description("Send input to the application")
        .argument("[input]", "input payload")
        .addOption(
            new Option(
                "--from <address>",
                "input sender address (default: devnet account 8)",
            ).argParser(parseAddress),
        )
        .addOption(
            new Option(
                "--application <address>",
                "application address",
            ).argParser(parseAddress),
        )
        .addOption(
            new Option("--encoding <encoding>", "input encoding").choices([
                "hex",
                "string",
                "abi",
                "abi-packed",
            ]),
        )
        .option("--abi-params <abi-params>", "input abi params")
        .option(
            "--project-name <string>",
            "name of project (used by docker compose and cartesi-rollups-node)",
        )
        .option("--rpc-url <url>", "RPC URL of the Cartesi Devnet")
        .action(async (input, options) => {
            const { application, from } = options;

            const projectName = getProjectName(options);

            // connect to anvil, so we can ask which account to impersonate
            const testClient = await connect(options);

            // the input sender, impersonated
            const account = from ?? (await getDefaultSender(testClient));

            // get dapp address from local node, or ask
            const applicationAddress = await getInputApplicationAddress({
                application,
                projectName,
            });

            const payload =
                (await encodeInput(input, options)) ||
                (await bytesInput({
                    abiParams: options.abiParams,
                    encoding: options.encoding,
                    message: "Input",
                }));

            const progress = ora("Sending input...").start();
            const { transactionHash } = await send({
                application: applicationAddress,
                client: testClient,
                from: account,
                payload,
                projectName,
            }).catch((error: unknown) => {
                progress.fail();
                throw error;
            });
            progress.succeed(
                `Input sent to ${applicationAddress}: ${transactionHash}`,
            );
        });
    return command;
};
