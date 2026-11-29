import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  listAllRoles: vi.fn(),
  listAttachedPolicies: vi.fn(),
  listInlinePolicyNames: vi.fn(),
}));

vi.mock("../src/aws/iam.js", () => ({
  listAllRoles: mocks.listAllRoles,
  listAttachedPolicies: mocks.listAttachedPolicies,
  listInlinePolicyNames: mocks.listInlinePolicyNames,
  getManagedPolicyDocument: vi.fn(async () => ({ doc: null })),
  getInlinePolicyDocument: vi.fn(async () => ({ doc: null })),
}));

vi.mock("../src/aws/bedrock.js", () => ({
  listGuardrails: vi.fn(async () => []),
  getGuardrailConfig: vi.fn(async () => ({ config: null })),
}));

vi.mock("@aws-sdk/client-bedrock", () => ({
  BedrockClient: class { async send() { return {}; } },
  GetModelInvocationLoggingConfigurationCommand: class {},
}));

vi.mock("@aws-sdk/client-cloudwatch-logs", () => ({
  CloudWatchLogsClient: class { async send() { return {}; } },
  DescribeLogGroupsCommand: class {},
}));

vi.mock("@aws-sdk/client-iam", () => ({ IAMClient: class {} }));

import { auditBedrockPosture } from "../src/tools/audit-bedrock-posture.js";

function role(name: string) {
  return {
    roleName: name,
    roleId: `AROA${name}`,
    arn: `arn:aws:iam::111122223333:role/${name}`,
    createDate: new Date("2024-01-01"),
    path: "/",
    assumeRolePolicyDocument: encodeURIComponent(JSON.stringify({ Version: "2012-10-17", Statement: [] })),
  };
}

describe("role selection and per-role read errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listAllRoles.mockResolvedValue([role("RoleA"), role("RoleB")]);
    mocks.listAttachedPolicies.mockResolvedValue([]);
    mocks.listInlinePolicyNames.mockResolvedValue([]);
  });

  it("returns an ERROR when roleName matches no role", async () => {
    const findings = await auditBedrockPosture({ roleName: "Typo" }, "us-east-1");
    const notFound = findings.find(f => f.ruleId === "role-not-found");
    expect(notFound?.status).toBe("ERROR");
    expect(findings.some(f => f.ruleId.startsWith("iam-wildcard"))).toBe(false);
  });

  it("returns an ERROR for a non-string roleName", async () => {
    const findings = await auditBedrockPosture({ roleName: 42 as unknown as string }, "us-east-1");
    expect(findings.find(f => f.ruleId === "role-not-found")?.status).toBe("ERROR");
  });

  it("keeps auditing other roles when one role's policy read fails", async () => {
    mocks.listAttachedPolicies.mockImplementation(async (_iam: unknown, name: string) => {
      if (name === "RoleA") throw new Error("NoSuchEntity");
      return [];
    });

    const findings = await auditBedrockPosture({}, "us-east-1");

    const readError = findings.find(f => f.ruleId === "iam-role-read-error");
    expect(readError?.status).toBe("ERROR");
    expect(readError?.resource).toContain("RoleA");
    // RoleB was still processed after RoleA's failure.
    expect(mocks.listAttachedPolicies).toHaveBeenCalledWith(expect.anything(), "RoleB");
  });
});
