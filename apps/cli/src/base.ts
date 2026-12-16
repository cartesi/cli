import { InvalidArgumentError } from "@commander-js/extra-typings";
import { execa } from "execa";
import fs from "node:fs";
import path from "node:path";
import {
    type Address,
    getAddress,
    type Hash,
    type Hex,
    isAddress,
    isHash,
    isHex,
    zeroHash,
} from "viem";
import { foundry } from "viem/chains";
import { type Config, parse } from "./config.js";
import {
    applicationFactoryAddress,
    authorityFactoryAddress,
    daveAppFactoryAddress,
    erc1155BatchPortalAddress,
    erc1155SinglePortalAddress,
    erc20PortalAddress,
    erc721PortalAddress,
    etherPortalAddress,
    inputBoxAddress,
    refundOutputBuilderAddress,
    selfHostedApplicationFactoryAddress,
    testFungibleTokenAddress,
    testMultiTokenAddress,
    testNonFungibleTokenAddress,
    testUsdcAddress,
    testUsdWithdrawalOutputBuilderAddress,
    usdWithdrawalOutputBuilderFactoryAddress,
} from "./contracts.js";
import { cartesiMachineStoredHash } from "./exec/index.js";
import { getApplicationAddress, getForkConfig } from "./exec/rollups.js";
import type { PsResponse } from "./types/docker.js";
import { assertForkConfig } from "./validations.js";

export const getContextPath = (...paths: string[]): string => {
    return path.join(".cartesi", ...paths);
};

/**
 * SDK image of the project, which built its machine snapshot. An invalid cartesi.toml is
 * reported rather than falling back to the default image, whose emulator may not load it.
 */
const getProjectSdk = (): string => getApplicationConfig(["cartesi.toml"]).sdk;

/**
 * Read the hash of the cartesi machine snapshot, if one exists. Without a
 * local cartesi-machine-stored-hash, it runs in the SDK image the snapshot was
 * built with, as an emulator of another version may not load it.
 * @param options sdk image of the project, read from cartesi.toml if not given
 */
export const getMachineHash = async (options?: {
    sdk?: string;
}): Promise<Hash | undefined> => {
    const imagePath = getContextPath("image");
    if (fs.existsSync(imagePath)) {
        const image = options?.sdk ?? getProjectSdk();
        return await cartesiMachineStoredHash.computeHash(imagePath, { image });
    }
    return undefined;
};

export const getApplicationConfig = (configPaths: string[]): Config => {
    const tomls = configPaths.map((configPath) => {
        if (fs.existsSync(configPath)) {
            return fs.readFileSync(configPath).toString();
        }
        if (configPath === "cartesi.toml") {
            return "";
        }
        throw new Error(`Config file ${configPath} does not exist`);
    });
    return parse(tomls);
};

export const getProjectName = (options: { projectName?: string }) => {
    return options.projectName ?? path.basename(process.cwd());
};

export type CartesiEnvironmentVariables = Record<string, string>;
/**
 * Generic function to get all environment variables that start with "CARTESI_"
 * It is the responsibility of the caller to filter and use only the relevant variables.
 * @returns A record of environment variables with keys starting with "CARTESI_"
 */
export function getCartesiEnvironmentVariables(): CartesiEnvironmentVariables {
    const env: CartesiEnvironmentVariables = {};
    for (const [key, value] of Object.entries(process.env)) {
        if (key.startsWith("CARTESI_") && value !== undefined) {
            env[key] = value;
        }
    }
    return env;
}

export type AddressBook = Record<string, Address>;

export const getAddressBook = async (options: {
    projectName?: string;
}): Promise<AddressBook> => {
    const forkConfig = await getForkConfig(options);
    const applicationAddress = await getApplicationAddress(options);

    if (forkConfig) {
        await assertForkConfig(forkConfig, { includePRT: true });
    }

    const chainId = forkConfig?.chainId ?? foundry.id;

    // this contract has different addresses on each of the supported chains
    const chainDaveAppFactoryAddress =
        daveAppFactoryAddress[chainId as keyof typeof daveAppFactoryAddress];

    // contracts that are present only on live chains, with equal addresses on all of them
    const forkContracts: AddressBook = {
        EntryPointV06: "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789",
        EntryPointV07: "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
        EntryPointV08: "0x4337084d9e255ff0702461cf8895ce9e3b5ff108",
        EntryPointV09: "0x433709009B8330FDa32311DF1C2AFA402eD8D009",
        LightAccountFactory: "0x00004EC70002a32400f8ae005A26081065620D20",
        SimpleAccountFactory: "0x9406Cc6185a346906296840746125a0E44976454",
        SmartAccountFactory: "0x000000a56Aaca3e9a4C479ea6b6CD0DbcB6634F5",
        KernelFactoryV2: "0x5de4839a76cf55d0c90e2061ef4386d962E15ae3",
        KernelFactoryV3: "0x6723b44Abeec4E71eBE3232BD5B455805baDD22f",
        KernelFactoryV3_1: "0xaac5D4240AF87249B3f71BC8E4A2cae074A3E419",
        VerifyingPaymasterV06: "0x28ec0633192d0cBd9E1156CE05D5FdACAcB93947",
        VerifyingPaymasterV07: "0xc5c97885C67F7361aBAfD2B95067a5bBdA603608",
    };

    // contracts that are present only on devnet state
    const devnetContracts: AddressBook = {
        TestToken: testFungibleTokenAddress,
        TestNFT: testNonFungibleTokenAddress,
        TestMultiToken: testMultiTokenAddress,
        TestUsdc: testUsdcAddress,
        TestUsdWithdrawalOutputBuilder: testUsdWithdrawalOutputBuilderAddress,
    };

    // contracts that are present on both devnet and live chains
    const commonContracts: AddressBook = {
        ApplicationFactory: applicationFactoryAddress,
        AuthorityFactory: authorityFactoryAddress,
        DaveAppFactory: chainDaveAppFactoryAddress,
        Erc1155BatchPortal: erc1155BatchPortalAddress,
        Erc1155SinglePortal: erc1155SinglePortalAddress,
        Erc20Portal: erc20PortalAddress,
        Erc721Portal: erc721PortalAddress,
        EtherPortal: etherPortalAddress,
        InputBox: inputBoxAddress,
        RefundOutputBuilder: refundOutputBuilderAddress,
        SelfHostedApplicationFactory: selfHostedApplicationFactoryAddress,
        UsdWithdrawalOutputBuilderFactory:
            usdWithdrawalOutputBuilderFactoryAddress,
    };

    // gather all contracts, depending whether is fork or devnet
    const contracts: AddressBook =
        forkConfig !== undefined
            ? {
                  ...commonContracts,
                  ...forkContracts,
              }
            : {
                  ...commonContracts,
                  ...devnetContracts,
              };

    if (applicationAddress) {
        contracts.Application = applicationAddress;
    }

    return contracts;
};

export const getServiceInfo = async (options: {
    projectName: string;
    service: string;
}): Promise<PsResponse | undefined> => {
    const { projectName, service } = options;

    // get service information
    const { stdout } = await execa("docker", [
        "compose",
        "--project-name",
        projectName,
        "ps",
        // --all so an exited container is still reported, instead of the
        // service simply vanishing from the output
        "--all",
        service,
        "--format",
        "json",
    ]);
    return stdout ? (JSON.parse(stdout) as PsResponse) : undefined;
};

export const getServiceState = async (options: {
    projectName: string;
    service: string;
}): Promise<string | undefined> => {
    const info = await getServiceInfo(options);
    return info?.State;
};

export const getServiceHealth = async (options: {
    projectName: string;
    service: string;
}): Promise<string | undefined> => {
    const info = await getServiceInfo(options);
    return info?.Health;
};

const ADDRESS_EXPECTED = "expected a checksummed or all-lowercase one";

/**
 * Checksum an address the user gave, refusing an invalid or empty one.
 * @param role what the address is for, named in the error
 */
export const toAddress = (value: string, role: string): Address => {
    if (!isAddress(value)) {
        throw new Error(
            `Invalid ${role}: ${value} is not a valid address, ${ADDRESS_EXPECTED}`,
        );
    }
    return getAddress(value);
};

/** Commander parser of an address option, as {@link toAddress}. */
export const parseAddress = (value: string): Address => {
    try {
        return toAddress(value, "address");
    } catch {
        // Commander's message already quotes the value
        throw new InvalidArgumentError(
            `Not a valid address, ${ADDRESS_EXPECTED}.`,
        );
    }
};

/**
 * Validate hex the user gave: `0x` and an even number of hex digits, whole
 * bytes, which would otherwise be padded, or sent as text.
 * @param role what the value is, named in the error
 */
export const toHexBytes = (value: string, role: string): Hex => {
    if (!value.startsWith("0x")) {
        throw new Error(`${role} must start with 0x`);
    }
    if (!isHex(value)) {
        throw new Error(`${role} must hold only hex digits after 0x`);
    }
    if (!isHex(value, { even: true })) {
        throw new Error(
            `${role} must have an even number of hex digits, a whole number of bytes`,
        );
    }
    return value;
};

/** Commander parser of a hex option, such as layer data, as {@link toHexBytes}. */
export const parseHex = (value: string): Hex => {
    try {
        return toHexBytes(value, "value");
    } catch {
        throw new InvalidArgumentError(
            "Not valid hex, expected 0x followed by an even number of hex digits.",
        );
    }
};

// an integer in decimal or in hex, as BigInt reads it, with a sign only in
// decimal, as BigInt refuses one in hex
const INTEGER = /^(?:\d+|0x[0-9a-fA-F]+)$/;
const SIGNED_INTEGER = /^(?:-?\d+|0x[0-9a-fA-F]+)$/;

/**
 * Whether a text is an integer that BigInt reads as written. An empty text,
 * which BigInt reads as 0, a fraction or an exponent is not.
 * @param options `signed` to also take a negative integer
 */
export const isInteger = (
    value: string,
    options: { signed?: boolean } = {},
): boolean => (options.signed ? SIGNED_INTEGER : INTEGER).test(value.trim());

/**
 * Parse a non-negative integer, such as a token ID or a number of units.
 * Fractions and anything else BigInt would misread are refused.
 */
export const parseBigint = (value: string): bigint => {
    if (!isInteger(value)) {
        throw new InvalidArgumentError("Not a non-negative integer.");
    }
    return BigInt(value.trim());
};

/**
 * Parse a comma separated list of non-negative integers. An empty item, as in
 * `1,,2` or `1,2,`, is refused instead of read as zero.
 */
export const parseBigintList = (value: string): bigint[] =>
    value.split(",").map((item, index) => {
        if (item.trim() === "") {
            throw new InvalidArgumentError(`Item ${index + 1} is empty.`);
        }
        if (!isInteger(item)) {
            throw new InvalidArgumentError(
                `Item ${index + 1} is not a non-negative integer.`,
            );
        }
        return BigInt(item.trim());
    });

export const parseHash = (value: string): Hash => {
    if (isHash(value)) {
        return value;
    }
    if (value !== "") {
        throw new InvalidArgumentError(`Invalid hash: ${value}`);
    }
    return zeroHash;
};

/**
 * Commander parser of a mnemonic account index
 */
export const parseAccountIndex = (value: string): number => {
    const index = Number(value);
    if (!Number.isSafeInteger(index) || index < 0) {
        throw new InvalidArgumentError("Not a valid account index.");
    }
    return index;
};

/**
 * Commander parser of an input index, in decimal or 0x-prefixed hexadecimal
 */
export const parseInputIndex = (value: string): bigint => {
    if (!/^(0x[0-9a-fA-F]+|[0-9]+)$/.test(value)) {
        throw new InvalidArgumentError("Not a valid input index.");
    }
    return BigInt(value);
};
