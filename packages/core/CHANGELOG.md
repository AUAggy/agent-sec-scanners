# Changelog

Notable changes to `@miaggy/core`. Follows semantic versioning.

## 0.4.0

- Markdown reports escape finding-derived text (`<`, `&`, backticks, brackets), and a `reference` becomes a link only for `http(s)` URLs. Report bytes change; goldens regenerated.

## 0.3.2

- HTML report references are links only for `http(s)` URLs; a `javascript:` or `data:` reference renders as inert text.
- MCP tool arguments are validated against each tool's `inputSchema`: unknown keys and primitive type mismatches return `isError` instead of reaching the handler.

## 0.3.1

- Corrected license holder to Miaggy. No code change.

## 0.3.0

### Added

- Report contexts accept an optional `metaLabels` field, so a pack can relabel
  the report's account and region meta line (mcp-audit uses "Machine" and
  "Scope"). Packs that omit it render as before.
- The HTML and markdown renderers now list `NOT_APPLICABLE` findings in a "Not
  assessed" section, so coverage and skip findings appear in the human report
  instead of only in the JSON output. Reports with no such findings render as
  before (the section is omitted).

### Changed

- The `roleplay-jailbreak` injection signature now matches the article "an" as
  well as "a", for example "pretend you are an uncensored model". This closes a
  previously documented detection gap.
