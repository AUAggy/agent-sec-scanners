import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditMcpConfig } from "../src/tools/audit-mcp-config.js";

describe("unrecognised config shape", () => {
  let root: string;
  let projectDir: string;
  let oldHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "mcp-audit-shape-"));
    projectDir = join(root, "project");
    mkdirSync(join(projectDir, ".claude"), { recursive: true });
    oldHome = process.env.HOME;
    process.env.HOME = join(root, "home");
  });

  afterEach(() => {
    if (oldHome === undefined) delete process.env.HOME;
    else process.env.HOME = oldHome;
    rmSync(root, { recursive: true, force: true });
  });

  it("names a dedicated MCP file that parses but has no server table", async () => {
    writeFileSync(join(projectDir, ".mcp.json"), "{}");
    const findings = await auditMcpConfig({ projectDir });
    const skip = findings.find(f => f.ruleId === "config-source-unrecognised");
    expect(skip?.status).toBe("NOT_APPLICABLE");
    expect(skip?.details).toContain("none of the server tables");
  });

  it("treats an empty mcpServers table as a normal zero-server config", async () => {
    writeFileSync(join(projectDir, ".mcp.json"), '{"mcpServers":{}}');
    const findings = await auditMcpConfig({ projectDir });
    expect(findings.some(f => f.ruleId === "config-source-unrecognised")).toBe(false);
  });

  it("does not flag a shared settings file with no MCP section", async () => {
    writeFileSync(join(projectDir, ".claude", "settings.json"), '{"permissions":{"allow":[]}}');
    const findings = await auditMcpConfig({ projectDir });
    expect(findings.some(f => f.ruleId === "config-source-unrecognised")).toBe(false);
  });
});
