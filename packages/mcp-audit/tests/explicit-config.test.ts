import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditMcpConfig } from "../src/tools/audit-mcp-config.js";
import { scanMcpManifests } from "../src/tools/scan-manifests.js";

describe("--config: explicit config file", () => {
  let root: string;
  let configPath: string;
  let oldHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "mcp-audit-explicit-"));
    configPath = join(root, "custom.json");
    oldHome = process.env.HOME;
    process.env.HOME = join(root, "home");
    writeFileSync(configPath, JSON.stringify({
      mcpServers: {
        custom: { command: process.execPath, args: ["server.js"], env: { API_KEY: `sk-${"a".repeat(24)}` } },
      },
    }));
  });

  afterEach(() => {
    if (oldHome === undefined) delete process.env.HOME;
    else process.env.HOME = oldHome;
    rmSync(root, { recursive: true, force: true });
  });

  it("audits the named file and attributes it to the custom client", async () => {
    const findings = await auditMcpConfig({ projectDir: root, configPath });
    const secret = findings.find(f => f.ruleId === "secrets-in-config");
    expect(secret?.resource).toContain("custom:custom");
  });

  it("reports a missing file instead of ignoring it", async () => {
    const findings = await auditMcpConfig({ projectDir: root, configPath: join(root, "missing.json") });
    expect(findings.find(f => f.ruleId === "config-source-unreadable")?.details).toContain("file not found");
  });

  it("treats the named file as project-scoped for the manifest scan", async () => {
    const { findings } = await scanMcpManifests({ projectDir: root, configPath, timeoutMs: 2000 });
    expect(findings.find(f => f.ruleId === "manifest-scan-skipped")?.resource).toContain("custom:custom");
  });
});
