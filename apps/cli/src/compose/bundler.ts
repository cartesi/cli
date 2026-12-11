import { toHex } from "viem";
import { getDevnetAccount } from "../devnet/accounts.js";
import {
    BUNDLER_EXECUTOR_INDEXES,
    BUNDLER_UTILITY_INDEX,
    DEVNET_FUNDING,
} from "../devnet/constants.js";
import type { ComposeFile, Config, Service } from "../types/compose.js";
import { DEFAULT_HEALTHCHECK } from "./common.js";

type ServiceOptions = {
    imageTag?: string;
};

/** The one-shot service that funds the bundler's accounts before it starts. */
export const BUNDLER_FUNDER_SERVICE = "bundler-funder";

/**
 * Funds the bundler's devnet accounts. The bundler waits for it, since it deploys its
 * simulation contracts with the utility account as it starts, and exits without ETH.
 * `anvil_setBalance` sets the balance, so a restart funds them again to the same amount.
 */
const funder = (imageTag: string): Service => ({
    image: `cartesi/sdk:${imageTag}`,
    restart: "no",
    entrypoint: ["sh", "-ec"],
    command: [
        [BUNDLER_UTILITY_INDEX, ...BUNDLER_EXECUTOR_INDEXES]
            .map(
                (index) =>
                    `cast rpc --rpc-url http://anvil:8545 anvil_setBalance ${getDevnetAccount(index).address} ${toHex(DEVNET_FUNDING)}`,
            )
            .join("\n"),
    ],
    depends_on: {
        anvil: { condition: "service_healthy" },
    },
});

const service = (options: ServiceOptions): Service => {
    const imageTag = options.imageTag ?? "latest";

    return {
        image: `cartesi/sdk:${imageTag}`,
        depends_on: {
            [BUNDLER_FUNDER_SERVICE]: {
                condition: "service_completed_successfully",
            },
        },
        command: [
            "alto",
            "--entrypoints",
            "0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789,0x0000000071727De22E5E9d8BAf0edAc6f37da032",
            "--log-level",
            "info",
            "--rpc-url",
            "http://anvil:8545",
            "--min-executor-balance",
            "0",
            "--utility-private-key",
            getDevnetAccount(BUNDLER_UTILITY_INDEX).privateKey,
            "--executor-private-keys",
            BUNDLER_EXECUTOR_INDEXES.map(
                (index) => getDevnetAccount(index).privateKey,
            ).join(","),
            "--safe-mode",
            "false",
            "--port",
            "4337",
            "--public-client-log-level",
            "error",
            "--wallet-client-log-level",
            "error",
            "--enable-debug-endpoints",
        ],
        healthcheck: {
            ...DEFAULT_HEALTHCHECK,
            test: ["CMD", "curl", "-fsS", "http://127.0.0.1:4337/health"],
        },
    };
};

const proxy = (): Config => {
    return {
        name: "bundler-proxy",
        content: `http:
    routers:
        bundler:
            rule: "PathPrefix(\`/bundler\`)"
            middlewares:
                - "cors"
                - "remove-bundler-prefix"
            service: bundler
    middlewares:
        cors:
            headers:
                accessControlAllowMethods:
                    - GET
                    - OPTIONS
                    - PUT
                accessControlAllowHeaders: "*"
                accessControlAllowOriginList:
                    - "*"
                accessControlMaxAge: 100
                addVaryHeader: true
        remove-bundler-prefix:
            replacePathRegex:
                regex: "^/bundler/(.*)"
                replacement: "/$1"
    services:
        bundler:
            loadBalancer:
                servers:
                    - url: "http://bundler:4337"`,
    };
};

export default (options: ServiceOptions): ComposeFile => ({
    configs: {
        bundler_proxy: proxy(),
    },
    services: {
        [BUNDLER_FUNDER_SERVICE]: funder(options.imageTag ?? "latest"),
        bundler: service(options),
        proxy: {
            configs: [
                {
                    source: "bundler_proxy",
                    target: "/etc/traefik/conf.d/bundler.yaml",
                },
            ],
        },
    },
});
