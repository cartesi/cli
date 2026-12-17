import dotenv from "dotenv";
import fs from "node:fs";
import { nvramHasImage, nvramImageFilename } from "./builder/nvram.js";
import type { Config, DriveConfig, ImageInfo, NvramConfig } from "./config.js";
import { cartesiMachine } from "./exec/index.js";
import type { ExecaOptionsDockerFallback } from "./exec/util.js";

const flashDrive = (label: string, drive: DriveConfig): string => {
    const { accountsDrive, format, mount, shared, user } = drive;
    const filename = `${label}.${format}`;
    const vars = [`label:${label}`, `data_filename:${filename}`];
    if (mount !== undefined) {
        vars.push(`mount:${mount}`);
    } else if (accountsDrive) {
        // the accounts drive is raw, cartesi-machine would try to mount it as it is backed by a file
        vars.push("mount:false");
    }
    if (user) {
        vars.push(`user:${user}`);
    }
    if (shared) {
        vars.push("shared");
    }
    // don't specify start and length
    return `--flash-drive=${vars.join(",")}`;
};

const nvram = (label: string, config: NvramConfig): string => {
    const { shared, size, user } = config;
    const vars = [`label:${label}`];
    if (size !== undefined) {
        vars.push(`length:${size}`);
    }
    if (nvramHasImage(config)) {
        vars.push(`data_filename:${nvramImageFilename(label)}`);
    }
    if (user) {
        vars.push(`user:${user}`);
    }
    if (shared) {
        vars.push("shared");
    }
    // don't specify start, let cartesi-machine place it
    return `--nvram=${vars.join(",")}`;
};

/**
 * Quote an environment variable value for the init script of the machine.
 * cartesi-machine writes `--env=NAME=VALUE` as `export NAME=VALUE` into that
 * script, which a shell runs, so the value goes between double quotes with the
 * characters the shell still reads there escaped: it arrives as written.
 */
export const quoteEnvValue = (value: string): string =>
    `"${value.replace(/[\\"$`]/g, "\\$&")}"`;

export type BootMachineOptions = {
    finalHash?: boolean;
    interactive?: boolean;
    store?: string;
};

export const buildMachineArgs = (
    config: Config,
    info: ImageInfo | undefined,
    bootOptions: BootMachineOptions,
): string[] => {
    const { machine } = config;
    const {
        assertRollingTemplate,
        env: envConfig,
        envFile,
        maxMCycle,
        ramLength,
        ramImage,
        useDockerEnv,
        useDockerWorkdir,
        user,
    } = machine;

    // environment variables injected into the cartesi-machine ENV, by
    // increasing precedence: docker image ENV, env_file, then the env object
    const envMap: Record<string, string> = {};

    // environment variables of docker image, each a NAME=VALUE entry split at
    // its first "=" only, as docker does, since the value may hold more
    if (useDockerEnv) {
        for (const variable of info?.env ?? []) {
            const separator = variable.indexOf("=");
            if (separator < 0) {
                envMap[variable] = "";
            } else {
                envMap[variable.slice(0, separator)] = variable.slice(
                    separator + 1,
                );
            }
        }
    }

    // environment variables from an .env file
    if (envFile) {
        Object.assign(envMap, dotenv.parse(fs.readFileSync(envFile)));
    }

    // environment variables explicitly defined in the config
    Object.assign(envMap, envConfig);

    const envs = Object.entries(envMap).map(
        ([key, value]) => `--env=${key}=${quoteEnvValue(value)}`,
    );

    // check if we need a rootfstype boot arg
    const root = config.drives.root;
    if (root?.format === "sqfs") {
        const definedRootfsType = config.machine.bootargs.find((arg) =>
            arg.startsWith("rootfstype="),
        );
        // not checking here if user intentionally defined wrong type
        if (!definedRootfsType) {
            config.machine.bootargs.push("rootfstype=squashfs");
        }
    }

    // bootargs from config string array
    const bootargs = machine.bootargs.map(
        (arg) => `--append-bootargs="${arg}"`,
    );

    // entrypoint from config or image info (Docker ENTRYPOINT + CMD)
    let entrypoint: string | undefined;

    if (machine.entrypoint) {
        entrypoint = machine.entrypoint;
    } else if (info && (info.entrypoint.length > 0 || info.cmd.length > 0)) {
        entrypoint = [...info.entrypoint, ...info.cmd].join(" ");
    }

    if (!entrypoint) {
        throw new Error(
            "Undefined machine entrypoint. Please define an entrypoint in your cartesi.toml config or in your Dockerfile.",
        );
    }

    const flashDrives = Object.entries(config.drives).map(([label, drive]) =>
        flashDrive(label, drive),
    );

    // keep the order the labels were declared in, as it affects the machine layout
    const nvrams = Object.entries(config.nvrams).map(([label, nvramConfig]) =>
        nvram(label, nvramConfig),
    );

    // command to change working directory if WORKDIR is defined
    const args = [
        ...bootargs,
        ...envs,
        ...flashDrives,
        ...nvrams,
        `--ram-length=${ramLength}`,
    ];
    if (ramImage) {
        args.push(`--ram-image=${ramImage}`);
    }
    if (assertRollingTemplate) {
        args.push("--assert-rolling-template");
    }
    if (bootOptions.finalHash) {
        args.push("--final-hash");
    }
    if (useDockerWorkdir && info?.workdir) {
        args.push(`--workdir="${info.workdir}"`);
    }
    if (bootOptions.interactive) {
        args.push("-it");
    }
    if (maxMCycle) {
        args.push(`--max-mcycle=${maxMCycle.toString()}`);
    }
    if (bootOptions.store) {
        args.push(`--store=${bootOptions.store}`);
    }
    if (user) {
        args.push(`--user=${user}`);
    }
    args.push("--");
    args.push(entrypoint);

    return args;
};

export const bootMachine = async (
    config: Config,
    info: ImageInfo | undefined,
    bootOptions: BootMachineOptions,
    options?: ExecaOptionsDockerFallback,
) => {
    // build the args first, so a configuration error is reported without spawning anything
    const args = buildMachineArgs(config, info, bootOptions);

    await cartesiMachine.assertVersion({ image: config.sdk });

    return cartesiMachine.boot(args, {
        image: config.sdk,
        ...options,
    });
};
