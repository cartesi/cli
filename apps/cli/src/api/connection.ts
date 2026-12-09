import { type Address, getAddress } from "viem";
import { getProjectName } from "../base.js";
import { getApplicationAddress } from "../exec/rollups.js";
import { connect, type DevnetClient, getDefaultSender } from "../wallet.js";

export type ConnectionOptions = {
    /**
     * Address of the application to interact with.
     * @default the application deployed to the local node
     */
    application?: Address;

    /**
     * Address of the transaction sender. The CLI signs for devnet account 40; any other
     * sender must be an account the RPC signs for, such as the devnet's accounts 0 to 9.
     * @default devnet account 40, which the CLI funds and signs for
     */
    from?: Address;

    /**
     * Name of the project (used by docker compose and cartesi-rollups-node).
     * @default basename of the current working directory
     */
    projectName?: string;

    /**
     * RPC URL of the Cartesi Devnet.
     * @default the anvil of the running project
     */
    rpcUrl?: string;

    /**
     * Client to send the transactions with.
     * @default a client connected to the devnet of the running project
     */
    client?: DevnetClient;
};

export type Connection = {
    /** Address of the application to interact with. */
    application: Address;

    /** Client connected to the devnet. */
    client: DevnetClient;

    /** Address of the transaction sender. */
    from: Address;

    /** Name of the project. */
    projectName: string;
};

/**
 * Resolve everything needed to send a transaction to a local environment: the
 * client, the sender and the application address, querying the running project
 * for whatever was not explicitly provided.
 * @param options connection options
 * @returns the resolved connection
 */
export const resolveConnection = async (
    options: ConnectionOptions,
): Promise<Connection> => {
    const projectName = getProjectName(options);

    // resolve the application address from the local node, if not provided.
    // A given address is checksummed, which also rejects a malformed one
    const application = options.application
        ? getAddress(options.application)
        : await getApplicationAddress({ projectName });
    if (!application) {
        throw new Error(
            `Unable to resolve the address of the application of project '${projectName}', make sure it is deployed, or define 'application'`,
        );
    }

    // connect to anvil, without prompting for the RPC URL
    const client =
        options.client ??
        (await connect({
            interactive: false,
            projectName,
            rpcUrl: options.rpcUrl,
        }));

    // the transaction sender. Checksummed, as the addresses read from the chain
    // are, for the deposits to compare them
    const from = options.from ? getAddress(options.from) : getDefaultSender();

    return { application, client, from, projectName };
};
