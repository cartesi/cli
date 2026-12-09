import { pbkdf2Sync } from "node:crypto";
import { type Address, type Hex, toHex } from "viem";
import {
    type HDAccount,
    HDKey,
    hdKeyToAccount,
    nonceManager,
} from "viem/accounts";
import { DEVNET_ACCOUNTS, DEVNET_MNEMONIC } from "./constants.js";

/**
 * Root key of the devnet mnemonic, derived on first use and kept for the process: the seed
 * (BIP-39, 2048 rounds of PBKDF2) is the costly step, the accounts under it are cheap.
 */
let root: HDKey | undefined;
const accounts = new Map<number, HDAccount>();

const devnetRoot = (): HDKey => {
    if (root === undefined) {
        const seed = pbkdf2Sync(
            DEVNET_MNEMONIC.normalize("NFKD"),
            "mnemonic",
            2048,
            64,
            "sha512",
        );
        root = HDKey.fromMasterSeed(seed);
    }
    return root;
};

const devnetHdAccount = (index: number): HDAccount => {
    if (!Number.isInteger(index) || index < 0 || index >= DEVNET_ACCOUNTS) {
        throw new Error(
            `There is no devnet account ${index}, the CLI derives accounts 0 to ${DEVNET_ACCOUNTS - 1}`,
        );
    }
    let account = accounts.get(index);
    if (account === undefined) {
        // the CLI signs for it, so the nonce manager hands out the nonces of
        // transactions sent at once, which the chain would report as the same
        account = hdKeyToAccount(devnetRoot(), {
            addressIndex: index,
            nonceManager,
        });
        accounts.set(index, account);
    }
    return account;
};

/**
 * Returns a devnet account by its index in the mnemonic, with the key the CLI signs with on
 * its behalf. The mnemonic is public, so the key is too.
 */
export const getDevnetAccount = (
    index: number,
): { address: Address; privateKey: Hex } => {
    const account = devnetHdAccount(index);
    const privateKey = account.getHdKey().privateKey;
    if (!privateKey) {
        throw new Error(`Devnet account ${index} has no private key`);
    }
    return { address: account.address, privateKey: toHex(privateKey) };
};

/**
 * Returns a devnet account the CLI signs with itself, so the RPC needs no unlocked account.
 */
export const getDevnetSigner = (index: number): HDAccount =>
    devnetHdAccount(index);

/**
 * Finds the index of a devnet account by its address.
 * @returns the index, or undefined if it isn't one of the accounts the CLI derives
 */
export const findDevnetAccountIndex = (
    address: Address,
): number | undefined => {
    const lower = address.toLowerCase();
    for (let index = 0; index < DEVNET_ACCOUNTS; index++) {
        if (devnetHdAccount(index).address.toLowerCase() === lower) {
            return index;
        }
    }
    return undefined;
};
