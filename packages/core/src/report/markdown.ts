// src/report/markdown.ts

import type { Finding } from "../types.js";
import type { RuleCatalogEntry } from "../registry.js";
import { computePostureScore } from "../score.js";

/** Escape untrusted text for a Markdown paragraph. `<`/`&` are neutralised so
 * a raw-HTML renderer cannot execute an injected tag. */
function escapeText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/`/g, "\\`");
}

/** Escape text placed inside a code span. */
function escapeCode(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/`/g, "\\`");
}

/** Percent-encode the characters that would break a Markdown link target. */
function escapeLinkTarget(url: string): string {
  return url.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\s/g, "%20");
}

function tableCell(text: string, max: number): string {
  return escapeText(text).replace(/\|/g, "\\|").replace(/\n/g, " ").slice(0, max);
}

export interface MarkdownReportOptions {
  region: string;
  title?: string;
  accountId?: string;
}

/** Pack-supplied context: the data a pack injects into the shared renderer. */
export interface MarkdownReportContext {
  /** Title used when the caller passes none. */
  defaultTitle: string;
  /** Executive-summary category for a finding's ruleId. */
  categorize: (ruleId: string) => string;
  /** Metadata lookup for threat/rationale blocks. */
  getRuleMetadata: (ruleId: string) => RuleCatalogEntry | undefined;
  /** Lines rendered after the closing "---" separator (attribution, frameworks cited). */
  footerLines: string[];
  /** Labels for the report meta line. Defaults: "Account" and "Region"
   * (cloud packs); a local-machine pack passes e.g. "Machine" and "Scope". */
  metaLabels?: { account?: string; region?: string };
}

export function buildMarkdownReport(
  findings: Finding[],
  opts: MarkdownReportOptions,
  ctx: MarkdownReportContext
): string {
  const title = opts.title ?? ctx.defaultTitle;

  // ── Summary statistics ─────────────────────────────────────
  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
  const byStatus = { FAIL: 0, PASS: 0, ERROR: 0, NOT_APPLICABLE: 0 };
  const byCategory = new Map<string, Finding[]>();

  for (const f of findings) {
    bySeverity[f.severity]++;
    byStatus[f.status]++;
    const category = ctx.categorize(f.ruleId);
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category)!.push(f);
  }

  const violations = findings.filter(f => f.status === "FAIL");
  const violationCount = violations.length;
  const notAssessed = findings.filter(f => f.status === "NOT_APPLICABLE");
  const postureScore = computePostureScore(findings);

  // ── Build markdown ─────────────────────────────────────────
  const lines: string[] = [];

  lines.push(`# ${escapeText(title)}`);
  lines.push("");
  lines.push(`**Generated:** ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`);
  lines.push(`**${ctx.metaLabels?.account ?? "Account"}:** ${escapeText(opts.accountId ?? "unknown")}`);
  lines.push(`**${ctx.metaLabels?.region ?? "Region"}:** ${escapeText(opts.region)}`);
  lines.push(`**Posture score:** ${postureScore}/100 | **Violations:** ${violationCount} | **Errors:** ${byStatus.ERROR}`);
  lines.push("");

  // Executive summary
  lines.push("## Executive Summary");
  lines.push("");
  const riskRating = bySeverity.critical > 0 ? "CRITICAL" :
                     bySeverity.high > 0 ? "HIGH" :
                     bySeverity.medium > 0 ? "MEDIUM" :
                     "LOW";
  lines.push(`**Overall Risk Rating:** ${riskRating}`);
  lines.push("");
  if (violationCount === 0) {
    lines.push("No security violations detected. Posture is clean across all evaluated controls.");
  } else {
    lines.push(`Found **${violationCount} security violation(s)** across ${byCategory.size} categor(ies):`);
    lines.push("");
    for (const [category, cats] of byCategory) {
      const fails = cats.filter(f => f.status === "FAIL").length;
      if (fails > 0) lines.push(`- **${category}:** ${fails} issue(s)`);
    }
    lines.push("");
    lines.push("> Address critical and high-severity findings within 24 hours. Medium findings within 7 days. Low findings during the next sprint.");
  }
  lines.push("");

  // Severity breakdown
  lines.push("## Severity Breakdown");
  lines.push("");
  lines.push("| Severity | Count |");
  lines.push("|----------|-------|");
  lines.push(`| Critical | ${bySeverity.critical} |`);
  lines.push(`| High     | ${bySeverity.high} |`);
  lines.push(`| Medium   | ${bySeverity.medium} |`);
  lines.push(`| Low      | ${bySeverity.low} |`);
  lines.push("");

  // Critical findings (full detail)
  const criticals = violations.filter(f => f.severity === "critical");
  if (criticals.length > 0) {
    lines.push("## Critical Findings");
    lines.push("");
    for (const f of criticals) {
      lines.push(`### ${escapeText(f.title)}`);
      lines.push("");
      lines.push(`- **Rule:** \`${f.ruleId}\``);
      lines.push(`- **Resource:** \`${escapeCode(f.resource)}\``);
      lines.push(`- **Compliance:** ${f.complianceFrameworks.join(", ")}`);
      const meta = ctx.getRuleMetadata(f.ruleId);
      if (meta) {
        lines.push("");
        lines.push(`**Threat:** ${escapeText(meta.threat)}`);
        lines.push("");
        lines.push(`**Why it matters:** ${escapeText(meta.rationale)}`);
      }
      lines.push("");
      lines.push(escapeText(f.details));
      lines.push("");
      lines.push("**Remediation:**");
      lines.push("");
      lines.push(escapeText(f.remediation));
      lines.push("");
      if (f.reference) {
        lines.push(/^https?:\/\//i.test(f.reference) ? `[Reference](${escapeLinkTarget(f.reference)})` : `Reference: ${escapeText(f.reference)}`);
        lines.push("");
      }
      lines.push("---");
      lines.push("");
    }
  }

  // High findings (full detail)
  const highs = violations.filter(f => f.severity === "high");
  if (highs.length > 0) {
    lines.push("## High Findings");
    lines.push("");
    for (const f of highs) {
      lines.push(`### ${escapeText(f.title)}`);
      lines.push("");
      lines.push(`- **Rule:** \`${f.ruleId}\` | **Compliance:** ${f.complianceFrameworks.join(", ")}`);
      const meta = ctx.getRuleMetadata(f.ruleId);
      if (meta) {
        lines.push("");
        lines.push(`**Threat:** ${escapeText(meta.threat)}`);
        lines.push("");
        lines.push(`**Why it matters:** ${escapeText(meta.rationale)}`);
      }
      lines.push("");
      lines.push(escapeText(f.details));
      lines.push("");
      lines.push(`**Fix:** ${escapeText(f.remediation.split("\n")[0])}`);
      lines.push("");
    }
  }

  // Medium & Low (compact table)
  const others = violations.filter(f => f.severity !== "critical" && f.severity !== "high");
  if (others.length > 0) {
    lines.push("## Other Findings");
    lines.push("");
    lines.push("| Severity | Rule | Resource | Summary |");
    lines.push("|----------|------|----------|---------|");
    for (const f of others) {
      const summary = tableCell(f.details, 100);
      lines.push(`| ${f.severity} | \`${f.ruleId}\` | \`${escapeCode(f.resource.slice(0, 50))}\` | ${summary} |`);
    }
    lines.push("");
  }

  // Remediation roadmap
  lines.push("## Remediation Roadmap");
  lines.push("");
  lines.push("| Priority | Rule | Effort | Action |");
  lines.push("|----------|------|--------|--------|");
  for (const f of violations) {
    const effort = f.severity === "critical" ? "< 1 hour" :
                   f.severity === "high" ? "< 1 day" :
                   f.severity === "medium" ? "< 1 week" : "Next sprint";
    lines.push(`| ${f.severity.toUpperCase()} | \`${f.ruleId}\` | ${effort} | ${escapeText(f.title)} |`);
  }
  lines.push("");

  // Compliance mapping
  lines.push("## Compliance Mapping");
  lines.push("");
  const frameworks = new Map<string, string[]>();
  for (const f of violations) {
    for (const cf of f.complianceFrameworks) {
      if (!frameworks.has(cf)) frameworks.set(cf, []);
      frameworks.get(cf)!.push(f.ruleId);
    }
  }
  lines.push("| Framework | Violated Rules |");
  lines.push("|-----------|----------------|");
  for (const [fw, rules] of [...frameworks.entries()].sort()) {
    lines.push(`| ${fw} | ${[...new Set(rules)].map(r => `\`${r}\``).join(", ")} |`);
  }
  lines.push("");

  // Not assessed (coverage)
  if (notAssessed.length > 0) {
    lines.push("## Not Assessed");
    lines.push("");
    lines.push("Discovered but not fully checked. Each is named with the reason, so an empty findings list never means a server was skipped silently.");
    lines.push("");
    lines.push("| Resource | Reason |");
    lines.push("|----------|--------|");
    for (const f of notAssessed) {
      const reason = tableCell(f.details, 180);
      lines.push(`| \`${escapeCode(f.resource.slice(0, 60))}\` | ${reason} |`);
    }
    lines.push("");
  }

  // Posture score
  lines.push("## Posture Score");
  lines.push("");
  lines.push(`**${postureScore}/100**`);
  lines.push("");
  lines.push("Score = 100 minus weighted violations (critical: 25, high: 10, medium: 3, low: 1). A clean account scores 100; a single critical finding caps the score at 75.");
  lines.push("");

  // Footer
  lines.push("---");
  lines.push("");
  for (const line of ctx.footerLines) {
    lines.push(line);
  }

  return lines.join("\n");
}
