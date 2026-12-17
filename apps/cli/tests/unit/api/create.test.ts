import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { packTar } from "modern-tar";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { create, DirectoryNotEmptyError } from "../../../src/api/create.js";

// the template files, as codeload serves them under the repository's folder
const TEMPLATE = {
    Dockerfile: "FROM template\n",
    "src/index.ts": "console.log('template');\n",
};

const tarball = async (
    files: Record<string, string | Uint8Array> = TEMPLATE,
) => {
    const tar = await packTar(
        Object.entries(files).map(([name, body]) => ({
            body,
            header: {
                name: `application-templates-prerelease-sdk-12/typescript/${name}`,
                size: Buffer.byteLength(body),
            },
        })),
    );
    return Bun.gzipSync(tar);
};

describe("create", () => {
    const realFetch = globalThis.fetch;
    let directory: string;
    let fetched: string[];

    /** Serves the template, or the given status, instead of codeload. */
    const serve = (status = 200) => {
        globalThis.fetch = (async (url: string | URL | Request) => {
            fetched.push(String(url));
            return status === 200
                ? new Response(await tarball())
                : new Response("Not Found", {
                      status,
                      statusText: "Not Found",
                  });
        }) as typeof fetch;
    };

    /** Serves the given bytes as the tarball. */
    const serveBody = (body: Uint8Array | string | ReadableStream) => {
        globalThis.fetch = (async (url: string | URL | Request) => {
            fetched.push(String(url));
            return new Response(body);
        }) as typeof fetch;
    };

    beforeEach(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), "create-"));
        fetched = [];
        serve();
    });

    afterEach(() => {
        globalThis.fetch = realFetch;
        fs.chmodSync(directory, 0o700);
        for (const entry of fs.readdirSync(directory, { recursive: true })) {
            const entryPath = path.join(directory, entry.toString());
            if (fs.statSync(entryPath).isDirectory()) {
                fs.chmodSync(entryPath, 0o700);
            }
        }
        fs.rmSync(directory, { force: true, recursive: true });
    });

    const read = (dir: string, name: string) =>
        fs.readFileSync(path.join(dir, name), "utf-8");

    it("should create the application in a new directory", async () => {
        const dir = path.join(directory, "app");
        expect(
            await create({ name: dir, template: "typescript" }),
        ).toMatchObject({
            dir,
        });
        expect(read(dir, "Dockerfile")).toBe(TEMPLATE.Dockerfile);
        expect(read(dir, "src/index.ts")).toBe(TEMPLATE["src/index.ts"]);
    });

    it("should create the application in an empty directory", async () => {
        const dir = path.join(directory, "app");
        fs.mkdirSync(dir);
        await create({ name: dir, template: "typescript" });
        expect(read(dir, "Dockerfile")).toBe(TEMPLATE.Dockerfile);
    });

    // it overwrote the files of the same name and reported success
    it("should refuse a directory that holds files, before downloading", async () => {
        const dir = path.join(directory, "app");
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, "Dockerfile"), "FROM mine\n");
        fs.writeFileSync(path.join(dir, "notes.txt"), "mine\n");

        const error = await create({ name: dir, template: "typescript" }).catch(
            (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(DirectoryNotEmptyError);
        expect(error).toMatchObject({
            directory: dir,
            message: `Directory ${dir} is not empty`,
        });
        expect(fetched).toEqual([]);
        expect(read(dir, "Dockerfile")).toBe("FROM mine\n");
        expect(fs.existsSync(path.join(dir, "src"))).toBe(false);
    });

    it("should write the template over the files when forced", async () => {
        const dir = path.join(directory, "app");
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, "Dockerfile"), "FROM mine\n");
        fs.writeFileSync(path.join(dir, "notes.txt"), "mine\n");

        await create({ force: true, name: dir, template: "typescript" });
        expect(read(dir, "Dockerfile")).toBe(TEMPLATE.Dockerfile);
        expect(read(dir, "notes.txt")).toBe("mine\n");
    });

    it("should leave no directory behind when the download fails", async () => {
        serve(404);
        const dir = path.join(directory, "app");
        await expect(
            create({ branch: "nope", name: dir, template: "typescript" }),
        ).rejects.toThrow("Failed to download template: Not Found");
        expect(fs.existsSync(dir)).toBe(false);
    });

    it("should stop the download when it fails", async () => {
        let cancelled = false;
        globalThis.fetch = (async () =>
            new Response(
                new ReadableStream({
                    pull: () => new Promise(() => {}),
                    cancel() {
                        cancelled = true;
                    },
                }),
                { status: 404, statusText: "Not Found" },
            )) as unknown as typeof fetch;
        await expect(
            create({
                name: path.join(directory, "app"),
                template: "typescript",
            }),
        ).rejects.toThrow("Failed to download template: Not Found");
        expect(cancelled).toBe(true);
    });

    it("should leave no directory behind when the download is corrupt", async () => {
        serveBody("not a tarball");
        const dir = path.join(directory, "app");
        await expect(
            create({ name: dir, template: "typescript" }),
        ).rejects.toThrow();
        expect(fs.existsSync(dir)).toBe(false);
    });

    it("should leave no directory behind when the download is cut short", async () => {
        const full = await tarball();
        serveBody(full.subarray(0, Math.floor(full.length / 2)));
        const dir = path.join(directory, "app");
        await expect(
            create({ name: dir, template: "typescript" }),
        ).rejects.toThrow();
        expect(fs.existsSync(dir)).toBe(false);
    });

    it("should remove the extracted files when the download is cut late", async () => {
        const full = await tarball({
            ...TEMPLATE,
            "big.bin": randomBytes(1 << 20),
        });
        const dir = path.join(directory, "app");
        let extractedBeforeFailing = false;
        serveBody(
            new ReadableStream({
                start(controller) {
                    controller.enqueue(full.subarray(0, full.length - 4096));
                },
                async pull(controller) {
                    for (let i = 0; i < 100 && !extractedBeforeFailing; i++) {
                        extractedBeforeFailing = fs.existsSync(
                            path.join(dir, "Dockerfile"),
                        );
                        await Bun.sleep(20);
                    }
                    controller.error(new Error("connection reset"));
                },
            }),
        );
        await expect(
            create({ name: dir, template: "typescript" }),
        ).rejects.toThrow();
        expect(extractedBeforeFailing).toBe(true);
        expect(fs.existsSync(dir)).toBe(false);
    });

    const asRoot = process.getuid?.() === 0;

    it.skipIf(asRoot)(
        "should keep the error of a failed create when the cleanup fails",
        async () => {
            const parent = path.join(directory, "parent");
            fs.mkdirSync(parent);
            let created = false;
            serveBody(
                new ReadableStream({
                    async pull(controller) {
                        for (let i = 0; i < 100 && !created; i++) {
                            created = fs.existsSync(path.join(parent, "app"));
                            await Bun.sleep(20);
                        }
                        // the folder created in it can't be removed anymore
                        fs.chmodSync(parent, 0o500);
                        controller.error(new Error("connection reset"));
                    },
                }),
            );
            const error = await create({
                name: path.join(parent, "app"),
                template: "typescript",
            }).catch((e: unknown) => e);
            expect(created).toBe(true);
            expect(error).toMatchObject({
                message: "connection reset",
                cause: { code: "EACCES" },
            });
        },
    );

    it.skipIf(asRoot)(
        "should stop the download when the directory can't be created",
        async () => {
            let cancelled = false;
            serveBody(
                new ReadableStream({
                    pull: () => new Promise(() => {}),
                    cancel() {
                        cancelled = true;
                    },
                }),
            );
            fs.chmodSync(directory, 0o500);
            await expect(
                create({
                    name: path.join(directory, "app"),
                    template: "typescript",
                }),
            ).rejects.toThrow("EACCES");
            expect(cancelled).toBe(true);
        },
    );

    it("should remove the folders it created on a path with ..", async () => {
        // as typed, which path.join would normalize
        const dir = `${directory}/tmpx/../app2/sub`;
        await expect(create({ name: dir, template: "python" })).rejects.toThrow(
            "not found",
        );
        expect(fs.readdirSync(directory)).toEqual([]);
    });

    it("should refuse a non-empty directory named through ..", async () => {
        const dir = path.join(directory, "app");
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, "Dockerfile"), "FROM mine\n");
        await expect(
            create({
                name: `${directory}/missing/../app`,
                template: "typescript",
            }),
        ).rejects.toBeInstanceOf(DirectoryNotEmptyError);
        expect(fetched).toEqual([]);
        expect(read(dir, "Dockerfile")).toBe("FROM mine\n");
    });

    it("should report the directory a name with .. creates", async () => {
        const result = await create({
            name: `${directory}/missing/../app`,
            template: "typescript",
        });
        expect(result.dir).toBe(path.join(directory, "app"));
        expect(fs.readdirSync(directory)).toEqual(["app"]);
    });

    it("should remove only the folders it created on a nested path", async () => {
        const parent = path.join(directory, "n1");
        fs.mkdirSync(parent);
        await expect(
            create({ name: path.join(parent, "n2/app"), template: "python" }),
        ).rejects.toThrow("not found");
        expect(fs.readdirSync(parent)).toEqual([]);
    });

    it("should create the application on a nested path", async () => {
        const dir = path.join(directory, "n1/n2/app");
        await create({ name: dir, template: "typescript" });
        expect(read(dir, "Dockerfile")).toBe(TEMPLATE.Dockerfile);
    });

    it("should fail when the branch has no such template", async () => {
        const dir = path.join(directory, "app");
        await expect(create({ name: dir, template: "python" })).rejects.toThrow(
            "Template python not found on branch prerelease/sdk-12",
        );
        expect(fs.existsSync(dir)).toBe(false);
    });

    it("should leave an existing empty directory when the create fails", async () => {
        const dir = path.join(directory, "app");
        fs.mkdirSync(dir);
        await expect(create({ name: dir, template: "python" })).rejects.toThrow(
            "not found",
        );
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it("should refuse a file in the place of the directory, before downloading", async () => {
        const file = path.join(directory, "app");
        fs.writeFileSync(file, "mine\n");
        await expect(
            create({ name: file, template: "typescript" }),
        ).rejects.toThrow(
            `${file} can't be a directory: it, or a folder on its path, is a file`,
        );
        expect(fetched).toEqual([]);
        expect(fs.readFileSync(file, "utf-8")).toBe("mine\n");
    });

    it("should refuse a file on the path of the directory, before downloading", async () => {
        const file = path.join(directory, "parent");
        fs.writeFileSync(file, "mine\n");
        const dir = path.join(file, "app");
        await expect(
            create({ name: dir, template: "typescript" }),
        ).rejects.toThrow(
            `${dir} can't be a directory: it, or a folder on its path, is a file`,
        );
        expect(fetched).toEqual([]);
    });

    it("should refuse a file in the place of the directory even when forced", async () => {
        const file = path.join(directory, "app");
        fs.writeFileSync(file, "mine\n");
        await expect(
            create({ force: true, name: file, template: "typescript" }),
        ).rejects.toThrow(
            `${file} can't be a directory: it, or a folder on its path, is a file`,
        );
        expect(fetched).toEqual([]);
        expect(fs.readFileSync(file, "utf-8")).toBe("mine\n");
    });

    it("should refuse a file on the path of the directory even when forced", async () => {
        const file = path.join(directory, "parent");
        fs.writeFileSync(file, "mine\n");
        const dir = path.join(file, "app");
        await expect(
            create({ force: true, name: dir, template: "typescript" }),
        ).rejects.toThrow(
            `${dir} can't be a directory: it, or a folder on its path, is a file`,
        );
        expect(fetched).toEqual([]);
    });

    it("should refuse an empty name or . in a directory that holds files", async () => {
        fs.writeFileSync(path.join(directory, "notes.txt"), "mine\n");
        const cwd = process.cwd();
        process.chdir(directory);
        try {
            for (const name of ["", "."]) {
                await expect(
                    create({ name, template: "typescript" }),
                ).rejects.toThrow("Directory . is not empty");
            }
        } finally {
            process.chdir(cwd);
        }
        expect(fetched).toEqual([]);
        expect(fs.readdirSync(directory)).toEqual(["notes.txt"]);
    });
});
