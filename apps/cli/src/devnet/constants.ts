/**
 * The devnet accounts: what the CLI derives from the test mnemonic, and which of them it
 * gives a role. It imports nothing, so any module can use it without an import cycle.
 */

/** Mnemonic of the devnet test accounts. It is public, so are the keys derived from it. */
export const DEVNET_MNEMONIC =
    "test test test test test test test test test test test junk";

/**
 * How many accounts the CLI derives from the devnet mnemonic: the 10 anvil funds and
 * unlocks, and the ones after them, up to the PRT pool's last.
 */
export const DEVNET_ACCOUNTS = 30;

/**
 * The PRT pool: devnet accounts a [prt.nodes.<label>] entry gets when it names none, in file
 * order. They come after the accounts anvil funds (0 to 9), which the developer uses, so a
 * pool account shares nonces with nothing else.
 */
export const PRT_POOL_START = 20;
export const PRT_POOL_SIZE = 10;

/** What the CLI gives an account it funds: what anvil gives its own accounts, 10 000 ETH. */
export const DEVNET_FUNDING = 10_000n * 10n ** 18n;
