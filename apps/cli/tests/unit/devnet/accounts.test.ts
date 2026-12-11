import { describe, expect, it } from "bun:test";
import { mnemonicToAccount } from "viem/accounts";
import {
    findDevnetAccountIndex,
    getDevnetAccount,
    getDevnetSigner,
} from "../../../src/devnet/accounts";
import {
    DEVNET_ACCOUNTS,
    DEVNET_MNEMONIC,
} from "../../../src/devnet/constants";

describe("getDevnetAccount", () => {
    it("should derive the account at the index of the devnet mnemonic", () => {
        const account = mnemonicToAccount(DEVNET_MNEMONIC, {
            addressIndex: 20,
        });
        expect(getDevnetAccount(20)).toEqual({
            address: account.address,
            privateKey: expect.stringMatching(/^0x[0-9a-f]{64}$/),
        });
    });

    it("should derive the first anvil account", () => {
        expect(getDevnetAccount(0).address).toBe(
            "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
        );
        expect(getDevnetAccount(0).privateKey).toBe(
            "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
        );
    });

    it("should derive the last account the CLI derives", () => {
        const index = DEVNET_ACCOUNTS - 1;
        expect(getDevnetAccount(index).address).toBe(
            mnemonicToAccount(DEVNET_MNEMONIC, { addressIndex: index }).address,
        );
    });

    it("should return the same account on every call", () => {
        expect(getDevnetAccount(3)).toEqual(getDevnetAccount(3));
        expect(getDevnetSigner(3)).toBe(getDevnetSigner(3));
    });

    it.each([-1, 1.5, DEVNET_ACCOUNTS])(
        "should fail for the index %s",
        (index) => {
            expect(() => getDevnetAccount(index)).toThrow(
                `There is no devnet account ${index}, the CLI derives accounts 0 to ${DEVNET_ACCOUNTS - 1}`,
            );
        },
    );
});

describe("getDevnetSigner", () => {
    it("should sign as the devnet account", () => {
        const signer = getDevnetSigner(5);
        expect(signer.address).toBe(getDevnetAccount(5).address);
        expect(signer.type).toBe("local");
    });

    // two transactions sent at once would otherwise read the same nonce
    it("should track the nonces of the transactions it signs", () => {
        expect(getDevnetSigner(5).nonceManager).toBeDefined();
    });
});

describe("findDevnetAccountIndex", () => {
    it("should find a devnet account by its address, in any case", () => {
        const { address } = getDevnetAccount(7);
        expect(findDevnetAccountIndex(address)).toBe(7);
        expect(
            findDevnetAccountIndex(address.toLowerCase() as `0x${string}`),
        ).toBe(7);
    });

    it("should not find an address outside the devnet accounts", () => {
        expect(
            findDevnetAccountIndex(
                "0x0000000000000000000000000000000000000001",
            ),
        ).toBeUndefined();
    });
});
