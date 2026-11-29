// src/types.ts
//
// The finding schema lives in @miaggy/core; this pack keeps its historical
// type names and its pack-local analysis types.

import type { Severity } from "@miaggy/core";

export type { Severity, FindingStatus } from "@miaggy/core";
export type { Finding as BedrockSecurityFinding } from "@miaggy/core";

/** The shape of a single policy statement that's been analyzed */
export interface AnalyzedStatement {
  sid: string;
  effect: "Allow" | "Deny";
  actions: string[];       // e.g. ["bedrock:InvokeModel", "bedrock:*"]
  resources: string[];     // e.g. ["*", "arn:aws:bedrock:..."]
  hasWildcardAction: boolean;
  hasWildcardResource: boolean;
  hasCondition: boolean;
  conditionKeys: string[]; // e.g. ["aws:SourceIp", "aws:RequestedRegion"]
  principals: string[];    // from trust policy — ["*"] = critical
  /** True if the statement uses NotAction (inverted action match — manual review). */
  usesNotAction: boolean;
  /** True if the statement uses NotResource (inverted resource match — manual review). */
  usesNotResource: boolean;
  /** Set when the policy document could not be parsed; rule engine surfaces this as ERROR. */
  parseError?: string;
}
