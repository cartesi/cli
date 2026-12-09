/**
 * The devnet accounts: what the CLI derives from the test mnemonic, and which of them it
 * gives a role. It imports nothing, so any module can use it without an import cycle.
 */

/** Mnemonic of the devnet test accounts. It is public, so are the keys derived from it. */
export const DEVNET_MNEMONIC =
    "test test test test test test test test test test test junk";

/**
 * How many accounts the CLI derives from the devnet mnemonic: the 10 anvil funds and
 * unlocks, and the ones after them, up to the CLI pool's last.
 */
export const DEVNET_ACCOUNTS = 50;

/**
 * The PRT pool: devnet accounts a [prt.nodes.<label>] entry gets when it names none, in file
 * order. They come after the accounts anvil funds (0 to 9), which the developer uses, so a
 * pool account shares nonces with nothing else.
 */
export const PRT_POOL_START = 20;
export const PRT_POOL_SIZE = 10;

/**
 * The CLI pool: devnet accounts the CLI signs with by default, one per role. They come after
 * the PRT pool, so accounts 0 to 9, which anvil funds and the developer uses, share nonces
 * and balances with none of them. The CLI funds them itself.
 */
export const CLI_POOL_START = 30;
export const CLI_POOL_SIZE = 20;

/** The rollups-node: deploys, claims, and pays the gas of withdraw and refund. */
export const NODE_SIGNER_INDEX = 30;

/** The rollups-node's PRT signer, while the node claims. */
export const NODE_PRT_SIGNER_INDEX = 31;

/** The default guardian of the emergency withdrawal, which can foreclose the application. */
export const GUARDIAN_INDEX = 32;

/** The default sender of `cartesi send` and `cartesi deposit`. */
export const SENDER_INDEX = 40;

/** The bundler's utility account, which deploys its simulation contracts when it starts. */
export const BUNDLER_UTILITY_INDEX = 34;

/** The bundler's executors, which submit the user operations. */
export const BUNDLER_EXECUTOR_INDEXES = [35, 36, 37, 38, 39] as const;

/** Whether a devnet account belongs to the CLI pool. */
export const isCliPoolIndex = (index: number): boolean =>
    index >= CLI_POOL_START && index < CLI_POOL_START + CLI_POOL_SIZE;

/** What the CLI gives an account it funds: what anvil gives its own accounts, 10 000 ETH. */
export const DEVNET_FUNDING = 10_000n * 10n ** 18n;
