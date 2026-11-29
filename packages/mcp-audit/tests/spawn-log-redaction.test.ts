import { describe, it, expect, vi, afterEach } from "vitest";
import { collectManifests } from "../src/collectors/manifest.js";
import type { McpConfigSnapshot } from "../src/types.js";

describe("spawn logging", () => {
  afterEach(() => vi.restoreAllMocks());

  it("prints the redacted command, never the secret", async () => {
    const logged: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(" "));
    });

    const secret = `ghp_${"a".repeat(30)}`;
    const snapshot: McpConfigSnapshot = {
      sources: [],
      servers: [{
        name: "probe", source: "/tmp/x.json", client: "claude-desktop",
        command: process.execPath,
        args: ["-e", "process.exit(1)", `--token=${secret}`],
        displayArgs: ["-e", "process.exit(1)", "--token=***"],
        env: {}, launchShape: "node",
      }],
    };

    await collectManifests(snapshot, { timeoutMs: 2000, startProjectServers: true });

    const output = logged.join("\n");
    expect(output).toContain("--token=***");
    expect(output).not.toContain(secret);
  });
});
