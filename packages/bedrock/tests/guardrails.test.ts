import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Pins the two constructional guardrails published in SECURITY.md and the READMEs:
 *  1. the Bedrock pack makes only read-level AWS calls;
 *  2. the family ships no network listener and no tool invocation.
 *
 * Grep-based checks in the READMEs are for humans; this test is the gate.
 */

const bedrockRoot = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

/** Every AWS command the Bedrock pack may construct, mapped to its IAM action. */
const COMMAND_TO_ACTION: Record<string, string> = {
  ListRolesCommand: "iam:ListRoles",
  GetRolePolicyCommand: "iam:GetRolePolicy",
  ListAttachedRolePoliciesCommand: "iam:ListAttachedRolePolicies",
  ListRolePoliciesCommand: "iam:ListRolePolicies",
  GetPolicyCommand: "iam:GetPolicy",
  GetPolicyVersionCommand: "iam:GetPolicyVersion",
  LookupEventsCommand: "cloudtrail:LookupEvents",
  DescribeTrailsCommand: "cloudtrail:DescribeTrails",
  GetModelInvocationLoggingConfigurationCommand: "bedrock:GetModelInvocationLoggingConfiguration",
  ListGuardrailsCommand: "bedrock:ListGuardrails",
  GetGuardrailCommand: "bedrock:GetGuardrail",
  FilterLogEventsCommand: "logs:FilterLogEvents",
  DescribeLogGroupsCommand: "logs:DescribeLogGroups",
};

const ALLOWED_AWS_SDK = new Set([
  "@aws-sdk/client-iam",
  "@aws-sdk/client-cloudtrail",
  "@aws-sdk/client-bedrock",
  "@aws-sdk/client-cloudwatch-logs",
]);

interface SourceFile {
  file: string;
  text: string;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

function readSources(dir: string): SourceFile[] {
  return walk(dir).map(file => ({ file, text: readFileSync(file, "utf-8") }));
}

const bedrockSources = readSources(join(bedrockRoot, "src"));

const familySources: SourceFile[] = readdirSync(join(repoRoot, "packages"), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .flatMap(entry => {
    try {
      return readSources(join(repoRoot, "packages", entry.name, "src"));
    } catch {
      return [];
    }
  });

function matches(sources: SourceFile[], pattern: RegExp): string[] {
  return sources
    .filter(({ text }) => pattern.test(text))
    .map(({ file }) => file.replace(`${repoRoot}/`, ""));
}

function commandsIn(sources: SourceFile[]): Set<string> {
  const found = new Set<string>();
  for (const { text } of sources) {
    for (const match of text.matchAll(/new\s+([A-Z][A-Za-z]*Command)\b/g)) found.add(match[1]);
  }
  return found;
}

function policyActions(): string[] {
  const policy = JSON.parse(readFileSync(join(bedrockRoot, "examples", "tool-iam-policy.json"), "utf-8"));
  return policy.Statement.flatMap((statement: { Action: string[] }) => statement.Action);
}

describe("read-only AWS surface", () => {
  it("constructs only the 13 allowlisted commands", () => {
    expect([...commandsIn(bedrockSources)].sort()).toEqual(Object.keys(COMMAND_TO_ACTION).sort());
  });

  it("maps every command to an action in the published IAM policy", () => {
    expect(policyActions().sort()).toEqual(Object.values(COMMAND_TO_ACTION).sort());
  });

  it("grants only read-level actions and no wildcard action", () => {
    for (const action of policyActions()) {
      expect(action).not.toBe("*");
      expect(action.split(":")[1]).toMatch(/^(List|Get|Lookup|Describe|Filter)/);
    }
  });

  it("imports only the four allowed AWS SDK clients", () => {
    const imported = new Set<string>();
    for (const { text } of bedrockSources) {
      for (const match of text.matchAll(/from\s+["'](@aws-sdk\/[^"']+)["']/g)) imported.add(match[1]);
    }
    expect([...imported].filter(pkg => !ALLOWED_AWS_SDK.has(pkg))).toEqual([]);
  });
});

describe("stdio-only surface", () => {
  it("imports no network server or listener and calls no .listen()", () => {
    expect(matches(familySources, /from\s+["']node:(http|https|net|tls|dgram|http2)["']/)).toEqual([]);
    expect(matches(familySources, /\bStreamableHTTPServerTransport\b/)).toEqual([]);
    expect(matches(familySources, /\.listen\s*\(/)).toEqual([]);
  });

  it("instantiates exactly one stdio server transport", () => {
    const transports = familySources.flatMap(({ text }) =>
      [...text.matchAll(/new\s+StdioServerTransport\s*\(/g)]
    );
    expect(transports).toHaveLength(1);
  });

  it("mcp-audit never invokes a tool or spawns a process directly", () => {
    const mcpAudit = readSources(join(repoRoot, "packages", "mcp-audit", "src"));
    expect(matches(mcpAudit, /\bcallTool\b/)).toEqual([]);
    expect(matches(mcpAudit, /\bchild_process\b/)).toEqual([]);
  });
});
