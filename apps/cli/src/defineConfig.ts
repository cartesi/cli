/**
 * Entrypoint of `@cartesi/cli/config`, the module a `cartesi.config.ts` file
 * imports:
 *
 * ```ts
 * import { defineConfig } from "@cartesi/cli/config";
 *
 * export default defineConfig({
 *     machine: { ramLength: "256Mi" },
 * });
 * ```
 *
 * It only carries the configuration types and the helpers that operate on
 * them, so importing it from a configuration file does not pull in the rest of
 * the CLI.
 */

export { mergeConfig } from "./config/merge.js";
export type {
    AccountsDriveMarker,
    Config,
    CrisiumKind,
    CrisiumMode,
    CrisiumPolicy,
    CrisiumSettings,
    DefaultBlock,
    DirectoryDriveConfig,
    DockerDriveConfig,
    DriveConfig,
    DriveFormat,
    EmptyDriveConfig,
    ExistingDriveConfig,
    ImageInfo,
    MachineConfig,
    NvramConfig,
    RunConfig,
    TarDriveConfig,
    WithdrawalConfig,
    WithdrawalOptions,
} from "./config/types.js";
export {
    MAX_NVRAMS,
    NVRAM_ALIGNMENT,
    DEFAULT_SDK_IMAGE,
    DEFAULT_SDK_VERSION,
    PREFERRED_PORT,
} from "./config/constants.js";
export {
    defaultConfig,
    defaultMachineConfig,
    defaultRootDriveConfig,
    defaultRunConfig,
} from "./config/defaults.js";
export {
    type ConfigCommand,
    type ConfigEnv,
    defineConfig,
    type Size,
    type UserAccountsDriveMarker,
    type UserConfig,
    type UserConfigExport,
    type UserConfigFn,
    type UserCrisiumSettings,
    type UserDirectoryDriveConfig,
    type UserDockerDriveConfig,
    type UserDriveConfig,
    type UserEmptyDriveConfig,
    type UserExistingDriveConfig,
    type UserMachineConfig,
    type UserNvramConfig,
    type UserTarDriveConfig,
    type UserWithdrawalOptions,
} from "./config/user.js";
