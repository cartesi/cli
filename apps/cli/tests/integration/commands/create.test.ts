import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { execa } from "execa";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cliPath } from "../devnet";

/**
 * `cartesi create` into a directory that holds files is refused before the
 * template is downloaded, so nothing here needs the network.
 */
describe("create", () => {
    let directory: string;

    beforeEach(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), "create-"));
    });

    afterEach(() => {
        fs.rmSync(directory, { force: true, recursive: true });
    });

    it("should refuse a directory that holds files, with exit code 1", async () => {
        const app = path.join(directory, "myapp");
        fs.mkdirSync(app);
        fs.writeFileSync(path.join(app, "Dockerfile"), "FROM mine\n");

        const { all, exitCode } = await execa(
            "node",
            [cliPath, "create", "myapp", "--template", "typescript"],
            { all: true, cwd: directory, reject: false },
        );

        expect(exitCode).toBe(1);
        expect(all).toContain(
            "Directory myapp is not empty. Use --force to write the template over its files.",
        );
        expect(all).not.toContain("Application created");
        expect(fs.readFileSync(path.join(app, "Dockerfile"), "utf-8")).toBe(
            "FROM mine\n",
        );
    });
});
