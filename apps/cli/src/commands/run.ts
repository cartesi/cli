import { Command, Option } from "@commander-js/extra-typings";
import { AbortPromptError, ExitPromptError } from "@inquirer/core";
import chalk from "chalk";
import { ExecaError } from "execa";
import ora from "ora";
import { build } from "../api/build.js";
import { logs } from "../api/logs.js";
import { run, type RunNotice, type RunResult } from "../api/run.js";
import { nodeAllowedEnvironmentVariables } from "../compose/node.js";
import { DEFAULT_SDK_VERSION } from "../config.js";
import {
    AVAILABLE_SERVICES,
    getDeployments,
    type RollupsDeployment,
    TERMINAL_APPLICATION_STATUSES,
} from "../exec/rollups.js";
import { keySelect } from "../prompts.js";
import { printBuildResult } from "./build.js";

const commaSeparatedList = (value: string) => value.split(",");

/** How often the interactive shell re-reads the application status. */
const STATUS_POLL_INTERVAL = 5_000;

/** Print configuration the run reported, as a warning or a dim note. */
const reportNotice = ({ level, message }: RunNotice) => {
    if (level === "warning") {
        console.warn(chalk.yellow(`WARNING: ${message}`));
    } else {
        console.log(chalk.dim(message));
    }
};

/**
 * Report an application that is no longer in the `OK` state. The node stops
 * processing inputs on a terminal status while still accepting them on-chain,
 * so without this the application goes quiet with no indication why.
 */
const reportApplicationStatus = (deployment: RollupsDeployment) => {
    const terminal = TERMINAL_APPLICATION_STATUSES.includes(deployment.status);
    const paint = terminal ? chalk.red : chalk.yellow;

    console.warn(
        paint(
            terminal
                ? `application ${deployment.name} is ${deployment.status} and stopped processing inputs`
                : `application ${deployment.name} is ${deployment.status}`,
        ),
    );

    if (deployment.reason) {
        console.warn(paint(`reason: ${deployment.reason}`));
    }

    console.warn(
        chalk.yellow(
            `run ${chalk.cyan("cartesi logs")} for details, or rebuild to deploy a new application`,
        ),
    );
};

const shell = async (options: {
    config: string[];
    node: RunResult;
    verbose: boolean;
}) => {
    const { config, node, verbose } = options;
    const { projectName } = node;

    let lastStatus = node.deployment?.status;
    let pendingReport: RollupsDeployment | undefined;

    /**
     * Re-read the deployed application and remember it when its status changed.
     * The prompt owns the terminal while it is open, so nothing is printed from
     * here -- the caller aborts the prompt and reports once it has closed.
     */
    const pollStatus = async (abort: () => void) => {
        const address = node.deployment?.address;
        if (!address) {
            return;
        }

        const deployments = await getDeployments({ projectName });
        const deployment = deployments.find((d) => d.address === address);
        if (!deployment || deployment.status === lastStatus) {
            return;
        }

        lastStatus = deployment.status;
        if (deployment.status !== "OK") {
            pendingReport = deployment;
            abort();
        }
    };

    while (true) {
        if (pendingReport) {
            reportApplicationStatus(pendingReport);
            pendingReport = undefined;
        }

        const controller = new AbortController();
        const watcher = setInterval(() => {
            pollStatus(() => controller.abort()).catch(() => {
                // a transient docker failure should not interrupt the session
            });
        }, STATUS_POLL_INTERVAL);

        try {
            const option = await keySelect(
                {
                    choices: [
                        { name: "View logs", value: "l" },
                        { name: "Build and redeploy", value: "b" },
                        { name: "Quit", value: "q" },
                    ] as const,
                },
                { signal: controller.signal },
            );
            switch (option) {
                case "l": {
                    try {
                        await logs({
                            follow: true,
                            projectName,
                            stream: true,
                        });
                    } catch (error: unknown) {
                        if (error instanceof ExecaError) {
                            // just continue gracefully
                            if (error.exitCode === 130) {
                                break;
                            }
                            throw error;
                        }
                    }
                    break;
                }
                case "b": {
                    // the PRT nodes read the machine the build replaces
                    await node.stopPrtNodes();

                    // build, showing what `cartesi build` shows
                    printBuildResult(
                        await build({
                            config,
                            progress: verbose ? "verbose" : "default",
                        }),
                    );

                    // redeploy, with the PRT nodes of the configuration now
                    const deployment = await node.deploy();
                    if (deployment) {
                        lastStatus = deployment.status;
                        pendingReport = undefined;
                    }

                    break;
                }
                case "q": {
                    return;
                }
            }
        } catch (error: unknown) {
            if (error instanceof AbortPromptError) {
                // the status changed while the prompt was open; report and re-prompt
                continue;
            }
            if (error instanceof ExitPromptError) {
                // gracefully exit
                return;
            }
            throw error;
        } finally {
            clearInterval(watcher);
        }
    }
};

export const createRunCommand = () => {
    return new Command("run")
        .description("Run a local cartesi node for the application.")
        .addOption(
            new Option(
                "--prt",
                "deploy the application on a PRT consensus, with the [prt] section of cartesi.toml",
            ).default(false),
        )
        .addOption(
            new Option(
                "--block-time <number>",
                "interval between blocks (in seconds)",
            )
                .argParser(Number)
                .default(2),
        )
        .addOption(
            new Option(
                "--cpus <number>",
                "number of cpu limits for the rollups-node",
            ).argParser(Number),
        )
        .addOption(
            new Option(
                "--default-block <string>",
                "default block to be used when fetching new blocks.",
            )
                .choices(["latest", "safe", "finalized"])
                .default("latest"),
        )
        .option("--dry-run", "show the docker compose configuration", false)
        .option(
            "--list-supported-variables",
            "Returns JSON formatted information about the environment variables allowed and which service will use them.",
            false,
        )
        .option(
            "--fork-url <url>",
            "RPC URL to fork from, passed to anvil (errors show only its host, as its path or query may hold an API key)",
        )
        .addOption(
            new Option(
                "--fork-block-number <number>",
                "block number to fork from",
            ).argParser(Number),
        )
        .addOption(
            new Option(
                "--memory <number>",
                "memory limit for the rollups-node in MB",
            ).argParser(Number),
        )
        .addOption(
            new Option(
                "--epoch-length <number>",
                "length of an epoch (in blocks)",
            )
                .argParser(Number)
                .default(720),
        )
        .option("-p, --port <number>", "port to listen on", Number)
        .addOption(
            new Option(
                "--claim-staging-period <number>",
                "claim staging period (in blocks). Number of blocks between a claim being submitted and accepted",
            )
                .argParser(Number)
                .default(0),
        )
        .option(
            "-c, --config <config>",
            "Path to the configuration file (.toml)",
            (value, prev) => prev.concat([value]),
            ["cartesi.toml"],
        )
        .addOption(
            new Option(
                "--runtime-version <version>",
                "version for Cartesi Rollups Runtime to use",
            )
                .default(DEFAULT_SDK_VERSION)
                .hideHelp(),
        )
        .option(
            "--project-name <string>",
            "name of project (used by docker compose and cartesi-rollups-node)",
        )
        .option(
            "--services <string>",
            `optional services to start, comma separated list from [${AVAILABLE_SERVICES.join(", ")}]`,
            commaSeparatedList,
            [],
        )
        .option("-v, --verbose", "verbose output", false)
        .action(async (options) => {
            const {
                prt,
                blockTime,
                config,
                cpus,
                defaultBlock,
                dryRun,
                epochLength,
                forkBlockNumber,
                forkUrl,
                memory,
                port,
                projectName,
                runtimeVersion,
                services,
                verbose,
                listSupportedVariables,
                claimStagingPeriod,
            } = options;

            if (listSupportedVariables) {
                const allowedVarsByService = {
                    rollupsNode: nodeAllowedEnvironmentVariables,
                };

                // output the allowed environment variables by service in a JSON format and quit
                process.stdout.write(
                    JSON.stringify(allowedVarsByService, null, 2),
                );
                return;
            }

            if (defaultBlock !== "finalized") {
                console.warn(
                    chalk.yellow(
                        `WARNING: default block is set to '${defaultBlock}', production configuration will likely use 'finalized'`,
                    ),
                );
            }

            // if TTY is not attached, run on foreground (not detached)
            const detach = !!process.stdin.isTTY;

            const node = await run({
                blockTime,
                claimStagingPeriod,
                config,
                cpus,
                defaultBlock,
                detach,
                dryRun,
                epochLength,
                forkBlockNumber,
                forkUrl,
                memory,
                onNotice: reportNotice,
                port,
                progress: verbose ? "verbose" : "default",
                projectName,
                prt,
                runtimeVersion,
                services,
                verbose,
            });

            if (dryRun) {
                // just show the docker compose configuration and quit
                if (node.config) {
                    process.stdout.write(node.config);
                }
                return;
            }

            if (!node.deployment) {
                console.warn(
                    chalk.yellow(
                        "machine snapshot not found, waiting for build",
                    ),
                );
            }

            const shutdown = async () => {
                const progress = ora().start(
                    `${chalk.cyan(node.projectName)} stopping...`,
                );
                try {
                    await node.stop();
                    progress.succeed(`${chalk.cyan(node.projectName)} stopped`);
                } catch (e: unknown) {
                    progress.fail(
                        e instanceof Error ? e.message : "Unknown error",
                    );
                }
                process.exit(0);
            };

            if (detach) {
                // inhibit SIGINT and SIGTERM, will be handled gracefully by the shell
                process.on("SIGINT", () => {});
                process.on("SIGTERM", () => {});

                await shell({ config, node, verbose });
                await shutdown();
            } else {
                process.on("SIGINT", shutdown);
                process.on("SIGTERM", shutdown);
                try {
                    await node.cmd;
                } catch (error: unknown) {
                    if (error instanceof ExecaError) {
                        // just continue gracefully
                        if (error.exitCode === 130) {
                            return;
                        }
                        throw error;
                    }
                }
            }
        });
};
