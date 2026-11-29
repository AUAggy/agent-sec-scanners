// src/collectors/discover.ts
//
// Filesystem discovery of MCP client configuration. Reads only; never
// executes anything it finds. A file that exists but cannot be parsed
// becomes an unreadable source (surfaced as a skip finding), never a crash
// and never a silent empty.

import { readFileSync, existsSync, statSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import type { ConfigSource, McpClient, McpConfigSnapshot, McpServerEntry } from "../types.js";
import { parseConfigDocument, parseGooseConfig } from "./parse.js";

interface CandidatePath {
  path: string;
  client: McpClient;
  /** Project-scoped files come from the repository being audited; user-scoped
   * files are the user's own state. They get different size limits. */
  scope: "project" | "user";
  /** A shared editor/project settings file, where the absence of a server
   * table is normal rather than a schema surprise. */
  shared?: boolean;
}

/** VS Code and its config-compatible forks. VS Code's MCP settings and any
 * VS Code extension's storage (e.g. Cline) live under a per-product directory
 * that differs by editor — `Code`, `Code - Insiders`, `VSCodium`. Enumerating
 * the known variants is degrade-safe (a path for an editor you don't run is
 * simply absent) and best-effort (new forks appear); the covered set is
 * documented in the README. Cursor and Windsurf are forks with their own MCP
 * config mechanisms and are handled separately. */
const VSCODE_VARIANTS = ["Code", "Code - Insiders", "VSCodium"];

function appDataDir(name: string, home: string, os: NodeJS.Platform): string {
  return os === "darwin" ? join(home, "Library", "Application Support", name) :
    os === "win32" ? join(process.env.APPDATA ?? join(home, "AppData", "Roaming"), name) :
    join(home, ".config", name);
}

/** Every config file this pack knows how to find, for a given project dir. */
export function candidatePaths(projectDir: string, home = homedir(), os = platform()): CandidatePath[] {
  const paths: CandidatePath[] = [
    { path: join(appDataDir("Claude", home, os), "claude_desktop_config.json"), client: "claude-desktop", scope: "user" },
    { path: join(projectDir, ".mcp.json"), client: "claude-code", scope: "project" },
    { path: join(projectDir, ".claude", "settings.json"), client: "claude-code", scope: "project", shared: true },
    { path: join(home, ".claude", "settings.json"), client: "claude-code", scope: "user", shared: true },
    { path: join(home, ".claude.json"), client: "claude-code", scope: "user", shared: true },
    { path: join(projectDir, ".cursor", "mcp.json"), client: "cursor", scope: "project" },
    { path: join(home, ".cursor", "mcp.json"), client: "cursor", scope: "user" },
    { path: join(projectDir, ".vscode", "mcp.json"), client: "vscode", scope: "project" },
  ];

  // VS Code family: user settings + Cline extension storage, per known variant.
  for (const variant of VSCODE_VARIANTS) {
    const userDir = join(appDataDir(variant, home, os), "User");
    paths.push({ path: join(userDir, "settings.json"), client: "vscode", scope: "user", shared: true });
    paths.push({ path: join(userDir, "globalStorage", "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json"), client: "cline", scope: "user" });
  }

  // Other JSON-config clients (home-level). Best-effort: schemas vary by version;
  // an unrecognized shape parses to zero servers, never a crash.
  paths.push({ path: join(home, ".codeium", "windsurf", "mcp_config.json"), client: "windsurf", scope: "user" });
  paths.push({ path: join(home, ".windsurf", "mcp_config.json"), client: "windsurf", scope: "user" });
  paths.push({ path: join(home, ".continue", "config.json"), client: "continue", scope: "user", shared: true });
  // Zed uses ~/.config/zed on macOS and Linux; %LOCALAPPDATA%\Zed on Windows.
  paths.push({
    path: os === "win32"
      ? join(process.env.LOCALAPPDATA ?? join(home, "AppData", "Local"), "Zed", "settings.json")
      : join(home, ".config", "zed", "settings.json"),
    client: "zed",
    scope: "user",
    shared: true,
  });

  // Goose (Block): YAML config, its own reader.
  paths.push({
    path: os === "win32"
      ? join(process.env.APPDATA ?? join(home, "AppData", "Roaming"), "Block", "goose", "config", "config.yaml")
      : join(home, ".config", "goose", "config.yaml"),
    client: "goose",
    scope: "user",
  });

  return paths;
}

/** Size limits. Project-scoped configs come from the repository being audited,
 * so they are capped tightly (four of them can exist at once). User-scoped files
 * are the user's own state — `~/.claude.json` grows with project history — so the
 * limit is only a memory safety valve. */
export const MAX_PROJECT_CONFIG_BYTES = 1 * 1024 * 1024;
export const MAX_USER_CONFIG_BYTES = 32 * 1024 * 1024;

/** Read and parse one candidate. Absent files are skipped silently (absence
 * is normal); present-but-unparseable files come back as unreadable. */
export function collectSource(candidate: CandidatePath): { source: ConfigSource; servers: McpServerEntry[] } | null {
  if (!existsSync(candidate.path)) return null;
  try {
    const stat = statSync(candidate.path);
    if (!stat.isFile()) {
      throw new Error("not a regular file; refusing to read it");
    }
    const limit = candidate.scope === "project" ? MAX_PROJECT_CONFIG_BYTES : MAX_USER_CONFIG_BYTES;
    if (stat.size > limit) {
      throw new Error(`config file is ${stat.size} bytes; the ${candidate.scope}-scoped limit is ${limit} bytes`);
    }
    const content = readFileSync(candidate.path, "utf-8");
    let servers: McpServerEntry[];
    let recognised = true;
    if (candidate.client === "goose") {
      servers = parseGooseConfig(content, candidate.path);
    } else {
      const parsed = parseConfigDocument(content, candidate.path, candidate.client);
      servers = parsed.entries;
      recognised = parsed.recognised;
    }
    // A dedicated MCP file with no recognised table is a coverage gap; a shared
    // settings file with no MCP section is simply a machine without servers.
    const status = recognised || candidate.shared ? "parsed" : "unrecognised-shape";
    return {
      source: { path: candidate.path, client: candidate.client, status, serverCount: servers.length },
      servers: servers.map(server => ({ ...server, scope: candidate.scope })),
    };
  } catch (err) {
    return {
      source: {
        path: candidate.path,
        client: candidate.client,
        status: "unreadable",
        error: (err as Error).message,
        serverCount: 0,
      },
      servers: [],
    };
  }
}

/** Read one file the caller named explicitly. Any client-shaped JSON is
 * accepted; the file is treated as project-scoped, so the manifest scan will
 * not start its servers without --start-project-servers. */
export function collectExplicitConfig(path: string): { source: ConfigSource; servers: McpServerEntry[] } {
  if (!existsSync(path)) {
    return {
      source: { path, client: "custom", status: "unreadable", error: "file not found", serverCount: 0 },
      servers: [],
    };
  }
  return collectSource({ path, client: "custom", scope: "project" })!;
}

/** Discover every configured MCP server visible from this machine + project,
 * plus any explicitly named config files. */
export function discoverMcpConfig(projectDir: string, configPaths: string[] = []): McpConfigSnapshot {
  const servers: McpServerEntry[] = [];
  const sources: ConfigSource[] = [];
  for (const candidate of candidatePaths(projectDir)) {
    const result = collectSource(candidate);
    if (!result) continue;
    sources.push(result.source);
    servers.push(...result.servers);
  }
  for (const path of configPaths) {
    const result = collectExplicitConfig(path);
    sources.push(result.source);
    servers.push(...result.servers);
  }
  return { servers, sources };
}
