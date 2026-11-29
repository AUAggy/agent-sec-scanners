# Changelog

Notable changes to `@miaggy/mcp-audit`. Follows semantic versioning.

## Unreleased

- `--config <file>` (CLI) and `configPath` (tools) read an explicit MCP config file in addition to discovery. Any client JSON shape with a server table is accepted; the file is treated as project-scoped, so the manifest scan still needs `--start-project-servers` to start its servers.

## 0.5.0

**Security release.**

- `secrets-in-env-block` is now `secrets-in-config`: literal credentials in `args` and remote URLs are detected as well, and the finding names where the secret is without printing it.
- `args`/`url` are redacted in findings, the baseline `spec`, drift text, and the pre-spawn stderr log. Raw values are kept only for the spawn. A baseline recorded before 0.5.0 may report one launch-spec change for a server with a secret in args/url; see `docs/baseline-format.md`.
- A dedicated MCP config file that parses but has none of its client's server tables is named as `config-source-unrecognised` instead of silently yielding zero servers. Shared editor settings files keep the graceful no-op.

## 0.4.0

**Security release.** The manifest scan no longer starts project-scoped servers (`.mcp.json`, `.vscode/mcp.json`, `.cursor/mcp.json`, `.claude/settings.json`) by default. Those files are commands from the repository being audited. Pass `--start-project-servers` (CLI) or `startProjectServers: true` (tool) to start them; skipped servers appear as `manifest-scan-skipped`. `snapshot` and `--baseline` follow the same rule.

- Each server command is logged to stderr immediately before it is spawned.

## 0.3.2

- `stripJsonComments` no longer backtracks across line terminators; whitespace-heavy JSONC from a repo-controlled `.vscode/mcp.json` or Zed `settings.json` can no longer hang the static audit (the old pattern was quadratic — 1 MiB took minutes).
- Project-scoped configs over 1 MiB and user-scoped files over 32 MiB are reported as an unreadable source instead of being read into memory; non-regular files (FIFO, device, directory) are refused. The split keeps a hostile repository from multiplying the limit across four project files while still allowing a large `~/.claude.json`.
- `dist-tags.latest` is validated as semver before it is used in the attestations URL, and provenance now requires an `attestations` array rather than any HTTP 200. A malformed packument becomes a skip finding naming the reason.
- Registry responses are capped at 20 MiB and redirects are refused; both adapters share the same HTTP helper.
- The `initialize` handshake and the manifest scan's client report the package version instead of hardcoded values.
- The report tool's schema now documents its `projectDir` and `baselinePath` inputs.

## 0.3.1

- Corrected license holder to Miaggy. No code change.

## 0.3.0

The static audit now accounts for every server it discovers, assesses PyPI
(`uvx`/`pipx`) servers, and reads more client config locations.

### Breaking

- **Drift baseline format is now version 2.** A server's identity changed from
  `client:name` to `client:name:source`, so two servers with the same name in
  different config locations no longer collapse into one baseline entry.
  Version-1 baselines are rejected on read as a `baseline-unreadable` finding.
  To migrate, run `mcp-audit snapshot` again to regenerate
  `mcp-audit-baseline.json`.

### Added

- Coverage-skip findings. Every discovered server that no rule assessed now
  produces a `NOT_APPLICABLE` finding naming the server, its launch shape, and
  why no rule ran. An empty findings list now means the tool looked and found
  nothing. Before, it could also mean the tool never looked at a server.
- PyPI servers. Servers launched with `uvx` or `pipx` are read as PyPI packages
  and checked for version pinning and maintenance signals; `uvx foo@latest` now
  reports as unpinned. PyPI publishes no install-script or provenance data, so
  those two rules cannot run for PyPI servers, and the coverage-skip names them
  as the residual.
- Project-scoped servers. Servers under `projects.<path>.mcpServers` in
  `~/.claude.json` (Claude Code) are now discovered, with the project path
  recorded in the finding's source.
- More clients. Goose (`config.yaml`) is fully supported, read without adding a
  YAML dependency. Windsurf, Cline, Continue, and Zed are supported on a
  best-effort basis: their config schemas change between versions, and an
  unrecognized shape yields zero servers rather than an error.
- VS Code variants. User settings are read from the `Code`, `Code - Insiders`,
  and `VSCodium` directories per OS, not only `Code`.

### Changed

- **Container images are out of scope, by design.** `docker` and `podman`
  servers are discovered and named with a coverage-skip, but their images are
  not assessed. Assessing them needs per-registry authentication and image-layer
  inspection, which is a container scanner's job (Trivy, Grype, Docker Scout).
  The README states the boundary.
- The report footer reads the version from `package.json` instead of a
  hardcoded string.
- The HTML report filename uses the local calendar date instead of the UTC date.

### Fixed

- Finding IDs include the config source, so two same-named servers in different
  locations no longer produce colliding IDs that a report could merge into one.
