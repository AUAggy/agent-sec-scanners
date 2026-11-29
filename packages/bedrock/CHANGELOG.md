# Changelog

Notable changes to `bedrock-security-mcp`. Follows semantic versioning.

## 0.4.1

- Documentation only: corrected the dependency summary (four AWS SDK clients plus `@miaggy/core`; the MCP SDK is transitive) and refreshed the pin example. No code change.

## 0.4.0

- `audit_bedrock_posture` returns an ERROR (`role-not-found`) when `roleName` matches no role, instead of a clean-looking IAM section.
- A failing `ListAttachedRolePolicies`/`ListRolePolicies` for one role becomes `iam-role-read-error`; the audit continues with the other roles.
- A failing `DescribeTrails` becomes `cloudtrail-describe-error` instead of assuming CloudTrail is enabled.
- The CLI prints the error message, not a stack trace, on a fatal error.

## 0.3.1

- Added `tests/guardrails.test.ts`: pins the read-only AWS command allowlist, the command-to-IAM-policy mapping, the four allowed SDK clients, and the stdio-only/no-tool-invocation properties. `npm test` now fails if either guardrail regresses.
- Corrected the read-only verification command in `SECURITY.md`, the root README, and this README: the old `\.send(new` form missed commands constructed across lines.
- `SECURITY.md`: added `Filter*` to the allowed-call list, fixed the dependency table (`@miaggy/core` is a direct dependency; the MCP SDK is transitive), corrected the `Resource: "*"` rationale, and refreshed the pin example to `@0.3.1`.
- The `initialize` handshake reports the package version instead of `0.1.0`; `generate_ai_posture_report` documents its `roleName` and `hoursBack` inputs.

## 0.3.0

- Aligned with shared engine `@miaggy/core` 0.3.x.
- Added canonical-source statement to README.
- Corrected license holder to Miaggy.
- Gap: previous release 0.2.0 (Jul 2026). See root notes for the restart.

## 0.2.0

- Moved to monorepo `AUAggy/agent-sec-scanners` (`packages/bedrock`).
- SLSA provenance now built from the monorepo.
- No functional change from 0.1.1.
