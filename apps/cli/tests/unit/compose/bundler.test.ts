import { describe, expect, it } from "bun:test";
import { toHex } from "viem";
import bundler, { BUNDLER_FUNDER_SERVICE } from "../../../src/compose/bundler";
import { getDevnetAccount } from "../../../src/devnet/accounts";
import { DEVNET_FUNDING } from "../../../src/devnet/constants";

const compose = bundler({ imageTag: "test" });
const service = compose.services?.bundler;
const funder = compose.services?.[BUNDLER_FUNDER_SERVICE];
const command = service?.command as string[];
const option = (name: string) => command[command.indexOf(name) + 1];
const range = (start: number, end: number) =>
    Array.from({ length: end - start + 1 }, (_, i) => start + i);

describe("bundler", () => {
    it("should sign with devnet account 34 as its utility account", () => {
        expect(option("--utility-private-key")).toBe(
            getDevnetAccount(34).privateKey,
        );
    });

    it("should sign with devnet accounts 35 to 39 as its executors", () => {
        expect(option("--executor-private-keys")).toBe(
            range(35, 39)
                .map((index) => getDevnetAccount(index).privateKey)
                .join(","),
        );
    });

    // it deploys its simulation contracts as it starts, and exits without ETH
    it("should start once its funder completes", () => {
        expect(service?.depends_on).toEqual({
            [BUNDLER_FUNDER_SERVICE]: {
                condition: "service_completed_successfully",
            },
        });
    });
});

describe("bundler funder", () => {
    it("should run once anvil is healthy", () => {
        expect(funder?.restart).toBe("no");
        expect(funder?.depends_on).toEqual({
            anvil: { condition: "service_healthy" },
        });
    });

    it("should fund devnet accounts 34 to 39, and no other", () => {
        const script = (funder?.command as string[] | undefined)?.[0];
        expect(script?.split("\n")).toEqual(
            range(34, 39).map(
                (index) =>
                    `cast rpc --rpc-url http://anvil:8545 anvil_setBalance ${getDevnetAccount(index).address} ${toHex(DEVNET_FUNDING)}`,
            ),
        );
    });
});
