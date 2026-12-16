import { Command, Option } from "@commander-js/extra-typings";
import chalk from "chalk";
import ora from "ora";
import {
    create,
    DEFAULT_TEMPLATES_BRANCH,
    DirectoryNotEmptyError,
    TEMPLATES,
} from "../api/create.js";

export const createCreateCommand = () => {
    return new Command("create")
        .argument("<name>", "application and directory name")
        .addOption(
            new Option("-t, --template <template>", "template name to use")
                .choices(TEMPLATES)
                .makeOptionMandatory(),
        )
        .option(
            "-b, --branch <branch>",
            "cartesi/application-templates repository branch name to use",
            DEFAULT_TEMPLATES_BRANCH,
        )
        .option(
            "--force",
            "create the application in a directory that holds files, overwriting those the template has",
            false,
        )
        .action(async (name, { branch, force, template }) => {
            const spinner = ora("Creating application...").start();
            try {
                const { dir } = await create({ branch, force, name, template });
                spinner.succeed(`Application created at ${chalk.cyan(dir)}`);
            } catch (e: unknown) {
                const message = e instanceof Error ? e.message : String(e);
                const hint =
                    e instanceof DirectoryNotEmptyError
                        ? ". Use --force to write the template over its files."
                        : "";
                spinner.fail(
                    `Error creating application: ${chalk.red(message + hint)}`,
                );
                // no application was created
                process.exitCode = 1;
            }
        });
};
