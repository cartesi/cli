import { describe, expect, it } from "bun:test";
import { parse } from "../../src/config.js";
import { buildMachineArgs, quoteEnvValue } from "../../src/machine.js";

// the --env arguments of a machine built from an image with the given ENV
const envArgs = (env: string[], toml = "") =>
    buildMachineArgs(
        parse([`[machine]\nentrypoint = "/bin/sh"\n${toml}`]),
        { cmd: [], entrypoint: [], env, workdir: "/" },
        {},
    ).filter((arg) => arg.startsWith("--env="));

const argsOf = (toml: string) =>
    buildMachineArgs(
        parse([`[machine]\nentrypoint = "/bin/sh"\n${toml}`]),
        undefined,
        {},
    );

const nvramArgs = (toml: string) =>
    argsOf(toml).filter((arg) => arg.startsWith("--nvram="));

const flashDriveArg = (toml: string, label: string) =>
    argsOf(toml).find((arg) => arg.startsWith(`--flash-drive=label:${label},`));

describe("buildMachineArgs", () => {
    it("should not emit any --nvram when none is configured", () => {
        expect(nvramArgs("")).toEqual([]);
    });

    it("should emit length only for a pristine nvram", () => {
        expect(nvramArgs('[nvrams.input]\nsize = "4Ki"')).toEqual([
            "--nvram=label:input,length:4096",
        ]);
    });

    it("should emit a data_filename for a shared nvram", () => {
        const toml = `
            [nvrams.output]
            size = "4Ki"
            shared = true
            user = "dapp"
        `;
        expect(nvramArgs(toml)).toEqual([
            "--nvram=label:output,length:4096,data_filename:output.raw,user:dapp,shared",
        ]);
    });

    it("should omit length for an nvram backed by an existing image", () => {
        expect(nvramArgs('[nvrams.seed]\nfilename = "./seed.raw"')).toEqual([
            "--nvram=label:seed,data_filename:seed.raw",
        ]);
    });

    it("should emit both length and data_filename when both are defined", () => {
        const toml = `
            [nvrams.seed]
            filename = "./seed.raw"
            size = "4Ki"
        `;
        expect(nvramArgs(toml)).toEqual([
            "--nvram=label:seed,length:4096,data_filename:seed.raw",
        ]);
    });

    it("should emit nvrams after all flash drives, in configuration order", () => {
        const toml = `
            [nvrams.output]
            size = "4Ki"

            [nvrams.input]
            size = "4Ki"
        `;
        const args = argsOf(toml);
        const lastFlashDrive = args.reduce(
            (last, arg, index) =>
                arg.startsWith("--flash-drive=") ? index : last,
            -1,
        );
        const firstNvram = args.findIndex((arg) => arg.startsWith("--nvram="));

        expect(lastFlashDrive).toBeGreaterThanOrEqual(0);
        expect(firstNvram).toBeGreaterThan(lastFlashDrive);
        expect(nvramArgs(toml)).toEqual([
            "--nvram=label:output,length:4096",
            "--nvram=label:input,length:4096",
        ]);
    });

    it("should not mount the accounts drive", () => {
        const toml = `
            [drives.accounts]
            builder = "empty"
            format = "raw"
            size = "4MB"
            accounts_drive = true
        `;
        expect(flashDriveArg(toml, "accounts")).toBe(
            "--flash-drive=label:accounts,data_filename:accounts.raw,mount:false",
        );
    });

    it("should keep an explicit mount of the accounts drive", () => {
        const toml = `
            [drives.accounts]
            builder = "empty"
            format = "raw"
            size = "4MB"
            mount = false
            user = "dapp"
            accounts_drive = true
        `;
        expect(flashDriveArg(toml, "accounts")).toBe(
            "--flash-drive=label:accounts,data_filename:accounts.raw,mount:false,user:dapp",
        );
    });
});

describe("buildMachineArgs environment", () => {
    it("should keep the whole value of an image ENV entry", () => {
        expect(
            envArgs([
                "APP_OPTS=--mode=prod",
                "DB_URL=postgres://app@db/app?sslmode=require&connect_timeout=10",
                "CONFIG_B64=eyJmZWUiOjMwfQ==",
                "SEPARATORS=a=b=c",
                "EMPTY=",
                "PLAIN=hello",
            ]),
        ).toEqual([
            '--env=APP_OPTS="--mode=prod"',
            '--env=DB_URL="postgres://app@db/app?sslmode=require&connect_timeout=10"',
            '--env=CONFIG_B64="eyJmZWUiOjMwfQ=="',
            '--env=SEPARATORS="a=b=c"',
            '--env=EMPTY=""',
            '--env=PLAIN="hello"',
        ]);
    });

    it("should keep a value with spaces", () => {
        expect(envArgs(["GREETING=hello world"])).toEqual([
            '--env=GREETING="hello world"',
        ]);
    });

    it("should escape what the init script's shell reads between double quotes", () => {
        expect(envArgs(['PRICE=cost$5 "net" `id` back\\slash'])).toEqual([
            '--env=PRICE="cost\\$5 \\"net\\" \\`id\\` back\\\\slash"',
        ]);
    });

    it("should escape the values of the env table too", () => {
        expect(envArgs([], '[machine.env]\nPRICE = "cost$5"')).toEqual([
            '--env=PRICE="cost\\$5"',
        ]);
    });

    it("should let the env table override the image ENV", () => {
        expect(
            envArgs(
                ["APP_OPTS=--mode=dev", "PLAIN=hello"],
                '[machine.env]\nAPP_OPTS = "--mode=prod"',
            ),
        ).toEqual(['--env=APP_OPTS="--mode=prod"', '--env=PLAIN="hello"']);
    });

    it("should ignore the image ENV when use_docker_env is off", () => {
        expect(
            envArgs(["APP_OPTS=--mode=prod"], "use_docker_env = false"),
        ).toEqual([]);
    });
});

describe("quoteEnvValue", () => {
    it("should quote a plain value", () => {
        expect(quoteEnvValue("hello")).toBe('"hello"');
        expect(quoteEnvValue("")).toBe('""');
    });

    it("should give every value back as written through a shell", () => {
        const values = [
            "--mode=prod",
            "eyJmZWUiOjMwfQ==",
            `cost$5 "net" \`id\` back\\slash $(id) $\{HOME}`,
            "a=b=c",
            "",
            "line1\nline2",
            "tail\\",
        ];
        const script = values
            .map(
                (value, index) =>
                    `export V${index}=${quoteEnvValue(value)}\nprintf '%s\\0' "$V${index}"`,
            )
            .join("\n");
        const { stdout } = Bun.spawnSync(["sh", "-c", script]);
        expect(stdout.toString().split("\0").slice(0, -1)).toEqual(values);
    });
});
