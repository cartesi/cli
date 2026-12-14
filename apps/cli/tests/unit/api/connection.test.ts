import { describe, expect, it } from "bun:test";
import { resolveConnection } from "../../../src/api/connection.js";
import type { DevnetClient } from "../../../src/wallet.js";

// never called, as every address is given
const client = {} as DevnetClient;

const application = "0x1111111111111111111111111111111111111111";
const sender = "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f";

describe("api/connection", () => {
    describe("resolveConnection", () => {
        it("should checksum the sender, as addresses read from the chain are", async () => {
            const connection = await resolveConnection({
                application,
                client,
                from: sender.toLowerCase() as `0x${string}`,
                projectName: "test",
            });
            expect(connection.from).toBe(sender);
        });

        it("should checksum the application", async () => {
            const connection = await resolveConnection({
                application: application.toLowerCase() as `0x${string}`,
                client,
                from: sender,
                projectName: "test",
            });
            expect(connection.application).toBe(application);
        });

        it("should reject a malformed sender", async () => {
            expect(
                resolveConnection({
                    application,
                    client,
                    from: "0x1234",
                    projectName: "test",
                }),
            ).rejects.toThrow("Invalid sender: 0x1234 is not a valid address");
        });

        // the CLI refuses it too, instead of sending from the default sender
        it("should reject a sender with a wrong checksum", async () => {
            const miscased = sender.replace("81E3", "81e3");
            expect(miscased).not.toBe(sender);
            expect(
                resolveConnection({
                    application,
                    client,
                    from: miscased as `0x${string}`,
                    projectName: "test",
                }),
            ).rejects.toThrow(
                `Invalid sender: ${miscased} is not a valid address`,
            );
        });

        it("should reject an application with a wrong checksum", async () => {
            const checksummed = "0xC9d131a9bE0442D9cfc328c95De36C8988203172";
            const miscased = "0xc9d131a9bE0442D9cfc328c95De36C8988203172";
            expect(
                resolveConnection({
                    application: miscased,
                    client,
                    from: sender,
                    projectName: "test",
                }),
            ).rejects.toThrow(
                `Invalid application: ${miscased} is not a valid address`,
            );
            const connection = await resolveConnection({
                application: checksummed,
                client,
                from: sender,
                projectName: "test",
            });
            expect(connection.application).toBe(checksummed);
        });

        it("should reject an empty application or sender", async () => {
            expect(
                resolveConnection({
                    application: "" as `0x${string}`,
                    client,
                    from: sender,
                    projectName: "test",
                }),
            ).rejects.toThrow("Invalid application:  is not a valid address");
            expect(
                resolveConnection({
                    application,
                    client,
                    from: "" as `0x${string}`,
                    projectName: "test",
                }),
            ).rejects.toThrow("Invalid sender:  is not a valid address");
        });
    });
});
