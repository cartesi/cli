import { Command } from "@commander-js/extra-typings";
import { describe, expect, it } from "bun:test";
import { addRecoveryOptions } from "../../../src/commands/recovery";

const application = "0xC9d131a9bE0442D9cfc328c95De36C8988203172";

const parse = (args: string[]) => {
    const command = addRecoveryOptions(new Command("recover"), "index")
        .exitOverride()
        .configureOutput({ writeErr: () => {} })
        .action(() => {});
    command.parse(["node", "recover", ...args]);
    return command.opts();
};

describe("addRecoveryOptions", () => {
    it("should take a valid application", () => {
        expect(parse(["--application", application]).application).toBe(
            application,
        );
        expect(
            parse(["--application", application.toLowerCase()]).application,
        ).toBe(application);
    });

    it("should refuse an empty or invalid application", () => {
        for (const value of ["", "bob", "0x123"]) {
            expect(() => parse(["--application", value])).toThrow(
                "Not a valid address, expected a checksummed or all-lowercase one.",
            );
        }
    });
});
