// src/types.ts
//
// The finding schema lives in @miaggy/core; these are the pack's snapshot
// types. Collectors produce them; rules are pure functions over them.

/** The MCP clients whose configuration this pack discovers. */
export type McpClient =
  | "claude-desktop" | "claude-code" | "cursor" | "vscode" | "goose"
  | "windsurf" | "cline" | "continue" | "zed" | "custom";

/** How a configured server is launched, normalized. This is the dimension the
 * Wave-1 pipeline was implicitly keying on (it only ever handled npm): making
 * it explicit lets coverage logic and future registry adapters dispatch on the
 * shape instead of "is npmPackage set", so no discovered server is silently
 * dropped. `remote` = a url entry with no local command. */
export type LaunchShape =
  | "npm"        // npx, bunx
  | "pypi"       // uvx, pipx
  | "container"  // docker, podman
  | "node"       // node <script>
  | "python"     // python, python3
  | "deno"
  | "go"
  | "ruby"       // ruby, gem
  | "jvm"        // java, jbang
  | "rust"       // cargo
  | "local-binary"
  | "remote";

/** A package spec parsed from a launch command, before the ecosystem is known.
 * The parse functions return this shape; `toEntry` tags it with an ecosystem. */
export interface NpmPackageRef {
  /** The raw spec as written, e.g. "@scope/server" or "server@1.2.3". */
  spec: string;
  /** Package name without the version, e.g. "@scope/server". */
  name: string;
  /** The pinned version, if any. Absent = floating (whatever the registry serves). */
  versionSpec?: string;
}

/** A package reference plus the registry ecosystem it resolves against. This is
 * what the rules and registry adapters dispatch on, so a new ecosystem is a new
 * adapter + one tag value, not a pipeline change. */
export interface RegistryRef extends NpmPackageRef {
  ecosystem: "npm" | "pypi";
}

/** One MCP server entry discovered in a client configuration file. */
export interface McpServerEntry {
  /** The server's key in the config file. */
  name: string;
  /** Absolute path of the config file it came from. */
  source: string;
  client: McpClient;
  command?: string;
  args: string[];
  /** Sanitized and secret-redacted forms for emission. `args`/`url` stay raw
   * for the spawn; everything user-visible uses these. */
  displayArgs?: string[];
  env: Record<string, string>;
  /** Remote server URL for sse/http-style entries (no local command). */
  url?: string;
  displayUrl?: string;
  /** How the server is launched. Always set by the collector. */
  launchShape: LaunchShape;
  /** Where the config lives: a repository file (project) or the user's own
   * state (user). Entries in `~/.claude.json` are user-scoped even when they
   * describe a project. Defaults to user when absent. */
  scope?: "project" | "user";
  /** Set when the launch command resolves a registry package (npm or PyPI). */
  packageRef?: RegistryRef;
}

/** A config file the collectors looked at. */
export interface ConfigSource {
  path: string;
  client: McpClient;
  status: "parsed" | "unreadable" | "unrecognised-shape";
  /** Parse/read error message when status is "unreadable". */
  error?: string;
  serverCount: number;
}

/** What the collectors hand to the rules. */
export interface McpConfigSnapshot {
  servers: McpServerEntry[];
  sources: ConfigSource[];
}

/** One tool from a server's live manifest. `description` is raw, untrusted
 * text kept for signature scanning; it is never emitted into findings except
 * through sanitized, length-capped excerpts. */
export interface ManifestTool {
  name: string;
  description: string;
  descriptionLength: number;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
    [key: string]: unknown;
  };
}

/** A server's tool manifest, collected via the initialize/tools-list handshake. */
export interface ToolManifest {
  serverName: string;
  client: McpClient;
  source: string;
  serverInfoName?: string;
  serverVersion?: string;
  tools: ManifestTool[];
}

/** npm registry facts about a server's package, fetched once per package. */
export interface RegistryInfo {
  name: string;
  exists: boolean;
  latestVersion?: string;
  maintainerCount?: number;
  /** ISO date of the most recent publish. */
  lastPublishDate?: string;
  /** True when the resolved version declares install/preinstall/postinstall. */
  hasInstallScript?: boolean;
  /** True when the resolved version has a registry provenance attestation. */
  hasProvenance?: boolean;
}
