import { Command } from "@commander-js/extra-typings";
import Table from "cli-table3";
import { accounts as getAccounts } from "../api/accounts.js";
import { ACCOUNT_ROLES, type CliAccount, describeSource } from "../signers.js";

/** Rows of a help section, every column but the last padded to its widest cell. */
const column = (rows: string[][]): string => {
    const widths = rows[0].map((_, index) =>
        Math.max(...rows.map((row) => row[index]?.length ?? 0)),
    );
    return rows
        .map((row) =>
            `  ${row
                .map((cell, index) =>
                    index < row.length - 1 ? cell.padEnd(widths[index]) : cell,
                )
                .join("  ")}`.trimEnd(),
        )
        .join("\n");
};

const help = `
Roles:
${column(ACCOUNT_ROLES.map(({ account, description, id }) => [id, description, account]))}

Overrides:
${column([
    [
        "node",
        "CARTESI_AUTH_MNEMONIC, CARTESI_AUTH_MNEMONIC_FILE, CARTESI_AUTH_MNEMONIC_ACCOUNT_INDEX,",
    ],
    [
        "",
        "CARTESI_AUTH_PRIVATE_KEY, CARTESI_AUTH_PRIVATE_KEY_FILE, CARTESI_AUTH_KIND",
    ],
    ["node-prt", "the same variables with the CARTESI_PRT_AUTH_ prefix"],
    ["guardian", "[withdrawal].guardian in cartesi.toml"],
    ["sender", "--from on send and deposit"],
    ["prt.<label>", "address or private_key_file in [prt.nodes.<label>]"],
])}

The CLI funds an account only while it is on its default devnet account. On a
plain devnet, it also gives a [prt.nodes] key of your own ETH when it has none.

Examples:
  cartesi accounts
  cast balance $(cartesi accounts guardian)
`;

const matches = (account: CliAccount, role: string): boolean =>
    account.role === role || (account.aliases ?? []).includes(role);

export const createAccountsCommand = () => {
    return new Command("accounts")
        .description(
            "Prints the accounts the CLI signs with and funds, with where each one comes from.",
        )
        .argument(
            "[role]",
            "a role, such as node, guardian or prt.<label>; when provided, prints only its addresses (useful for scripting)",
        )
        .option("--json", "Format output as json.")
        .option(
            "-c, --config <config>",
            "path to the configuration file",
            (value, prev) => prev.concat([value]),
            ["cartesi.toml"],
        )
        .addHelpText("after", help)
        .action((role, options, command) => {
            const { json } = options;
            const { accounts, warnings } = getAccounts({
                config: options.config,
            });
            for (const warning of warnings) {
                console.error(`warning: ${warning}`);
            }

            if (role !== undefined) {
                const selected = accounts.filter((account) =>
                    matches(account, role),
                );
                if (selected.length === 0) {
                    const roles = [
                        ...new Set(
                            accounts.flatMap((account) => [
                                account.role,
                                ...(account.aliases ?? []),
                            ]),
                        ),
                    ];
                    command.error(
                        `Unknown role: ${role}. Roles: ${roles.join(", ")}`,
                    );
                    return;
                }
                const addresses = selected.flatMap(({ address }) =>
                    address === undefined ? [] : [address],
                );
                if (addresses.length === 0) {
                    // e.g. "guardian: no accounts drive, so no emergency withdrawal..."
                    command.error(`${role}: ${describeSource(selected[0])}`);
                    return;
                }
                if (!json) {
                    // print only the addresses, for easy shell integration
                    console.log(addresses.join("\n"));
                } else {
                    process.stdout.write(
                        JSON.stringify(
                            addresses.length === 1 ? addresses[0] : addresses,
                        ),
                    );
                }
                return;
            }

            if (json) {
                process.stdout.write(JSON.stringify(accounts));
                return;
            }
            const table = new Table({
                head: ["Role", "Address", "Source", "Funded", "When"],
                chars: {
                    top: "",
                    "top-mid": "",
                    "top-left": "",
                    "top-right": "",
                    bottom: "",
                    "bottom-mid": "",
                    "bottom-left": "",
                    "bottom-right": "",
                    left: "",
                    "left-mid": "",
                    mid: "",
                    "mid-mid": "",
                    right: "",
                    "right-mid": "",
                    middle: " ",
                },
                style: { "padding-left": 0, "padding-right": 0 },
            });
            table.push(
                ...accounts.map((account) => [
                    [account.role, ...(account.aliases ?? [])].join(", "),
                    account.address ?? "-",
                    describeSource(account),
                    account.funded ? "yes" : "no",
                    account.when ?? "",
                ]),
            );
            console.log(table.toString());
        });
};
