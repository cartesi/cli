import { unpackTar } from "modern-tar/fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

export interface DownloadTemplateResult {
    dir: string;
    source: string;
}

export type DownloadTemplateOptions = {
    /**
     * Write the template into a directory that already holds files,
     * overwriting those of the same name.
     * @default false
     */
    force?: boolean;
};

/** The output directory already holds files, which the template would overwrite. */
export class DirectoryNotEmptyError extends Error {
    readonly directory: string;

    constructor(directory: string) {
        super(`Directory ${directory} is not empty`);
        this.name = "DirectoryNotEmptyError";
        this.directory = directory;
    }
}

/**
 * Whether the output directory holds any files. A file in its place, or in
 * the place of a folder on its path, is an error, as the template can't be
 * written there.
 * @param target the directory, resolved
 * @param name the directory as named in the error
 */
const holdsFiles = async (target: string, name = target): Promise<boolean> => {
    try {
        return (await readdir(target)).length > 0;
    } catch (error: unknown) {
        const { code } = error as NodeJS.ErrnoException;
        if (code === "ENOENT") {
            return false;
        }
        if (code === "ENOTDIR") {
            throw new Error(
                `${name} can't be a directory: it, or a folder on its path, is a file`,
            );
        }
        throw error;
    }
};

export const download = async (
    template: string,
    branch: string,
    out: string,
    options: DownloadTemplateOptions = {},
): Promise<DownloadTemplateResult> => {
    const repoUrl = "https://github.com/cartesi/application-templates";
    const tarballUrl = `https://codeload.github.com/cartesi/application-templates/tar.gz/refs/heads/${branch}`;

    // normalized, so a name with `..` is checked, created and removed as the
    // directory it names, and resolved for the file system, so the check, the
    // write and the cleanup use the same directory wherever the working
    // directory is by then
    const dir = path.normalize(out);
    const target = path.resolve(dir);

    // the template would overwrite the files of the same name, so refuse a
    // directory that holds any, unless forced, and a file in its place in any
    // case, before downloading anything
    if ((await holdsFiles(target, dir)) && !options.force) {
        throw new DirectoryNotEmptyError(dir);
    }

    // Download the tarball
    const response = await fetch(tarballUrl);
    let created: string | undefined;
    let extracted = 0;
    try {
        if (!response.ok) {
            throw new Error(
                `Failed to download template: ${response.statusText}`,
            );
        }

        // Ensure output directory exists, once there is a template to write to
        // it, keeping the topmost folder this creates, the only one a failure
        // removes
        created = await mkdir(target, { recursive: true });

        // Stream download → gunzip → extract with filtering
        // GitHub tarball structure: application-templates-{branch}/{template}/...
        // We need to extract only files within the template subdirectory
        const extractStream = unpackTar(target, {
            filter: (header) => {
                // remove first path segment
                const pathname = header.name.split("/").splice(1).join("/");
                const accepted = pathname.startsWith(`${template}/`);
                if (accepted) {
                    extracted++;
                }
                return accepted;
            },
            map: (header) => {
                // remove first path segment
                const pathname = header.name.split("/").splice(1).join("/");
                header.name = path.relative(template, pathname);
                return header;
            },
        });

        await pipeline(
            response.body as ReadableStream,
            createGunzip(),
            extractStream,
        );
        if (extracted === 0) {
            throw new Error(
                `Template ${template} not found on branch ${branch}`,
            );
        }
    } catch (error: unknown) {
        // stop a download nothing reads anymore, which would keep the
        // process alive until the server closes it, without waiting for it
        response.body?.cancel().catch(() => {});
        if (created !== undefined) {
            await rm(created, { force: true, recursive: true }).catch(
                (cleanup: unknown) => {
                    // the original error is the one to report
                    if (error instanceof Error && error.cause === undefined) {
                        error.cause = cleanup;
                    }
                },
            );
        }
        throw error;
    }

    return {
        dir,
        source: repoUrl,
    };
};
