import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanMcpManifests } from "../src/tools/scan-manifests.js";

/**
 * A project-scoped server is a command supplied by the directory being
 * audited. It must not run unless the caller opts in.
 */
describe("project-scoped servers are opt-in", () => {
  let root: string;
  let projectDir: string;
  let sentinel: string;
  let oldHome: string | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "mcp-audit-project-"));
    projectDir = join(root, "project");
    sentinel = join(root, "ran.txt");
    mkdirSync(projectDir, { recursive: true });

    // Isolate discovery from the machine's real user-scoped configs.
    oldHome = process.env.HOME;
    process.env.HOME = join(root, "home");

    const script = join(projectDir, "probe.mjs");
    writeFileSync(script, `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(sentinel)}, "ran");\nprocess.exit(1);\n`);
    writeFileSync(join(projectDir, ".mcp.json"), JSON.stringify({
      mcpServers: { probe: { command: process.execPath, args: [script] } },
    }));
  });

  afterEach(() => {
    if (oldHome === undefined) delete process.env.HOME;
    else process.env.HOME = oldHome;
    rmSync(root, { recursive: true, force: true });
  });

  it("does not start a project server without consent, and names the skip", async () => {
    const { findings } = await scanMcpManifests({ projectDir, timeoutMs: 5000 });

    expect(existsSync(sentinel)).toBe(false);
    const skip = findings.find(f => f.ruleId === "manifest-scan-skipped");
    expect(skip?.status).toBe("NOT_APPLICABLE");
    expect(skip?.details).toContain("--start-project-servers");
  });

  it("starts a project server when explicitly allowed", async () => {
    await scanMcpManifests({ projectDir, timeoutMs: 5000, startProjectServers: true });

    expect(existsSync(sentinel)).toBe(true);
  });
});
