import { describe, expect, it } from "bun:test";
import { zeroHash } from "viem";
import { formatStatusJson } from "../../../src/commands/status";
import type { RollupsDeployment } from "../../../src/exec/rollups";
import { account, application } from "../fixtures";

const deployment: RollupsDeployment = {
    name: "app",
    address: application,
    consensus: account,
    templateHash: zeroHash,
    epochLength: 720,
    status: "OK",
    enabled: true,
};

describe("formatStatusJson", () => {
    it("should write a deployment without a withdrawal config as is", () => {
        expect(
            JSON.parse(
                formatStatusJson({
                    status: "running",
                    deployments: [deployment],
                }),
            ),
        ).toEqual({ status: "running", deployments: [deployment] });
    });

    it("should write the withdrawal config bigints as decimal strings", () => {
        const withWithdrawal: RollupsDeployment = {
            ...deployment,
            withdrawalConfig: {
                accountsDriveStartIndex: 20480n,
                guardian: account,
                log2LeavesPerAccount: 0n,
                log2MaxNumOfAccounts: 3n,
                withdrawalOutputBuilder: application,
            },
        };

        expect(
            JSON.parse(
                formatStatusJson({
                    status: "running",
                    deployments: [withWithdrawal],
                }),
            ),
        ).toEqual({
            status: "running",
            deployments: [
                {
                    ...deployment,
                    withdrawalConfig: {
                        accountsDriveStartIndex: "20480",
                        guardian: account,
                        log2LeavesPerAccount: "0",
                        log2MaxNumOfAccounts: "3",
                        withdrawalOutputBuilder: application,
                    },
                },
            ],
        });
    });
});
