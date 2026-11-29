// src/redact.ts
//
// Secret classification and redaction for config values. Config files are
// untrusted input that ends up in findings, baselines and logs; a credential
// must never be emitted, in whole or in part.

const SECRET_VALUE_PATTERNS: Array<{ family: string; pattern: RegExp }> = [
  { family: "OpenAI/Anthropic-style key", pattern: /^sk-[A-Za-z0-9_-]{16,}$/ },
  { family: "AWS access key ID", pattern: /^AKIA[0-9A-Z]{16}$/ },
  { family: "GitHub token", pattern: /^gh[pousr]_[A-Za-z0-9]{20,}$/ },
  { family: "Slack token", pattern: /^xox[abprs]-/ },
  { family: "Google API key", pattern: /^AIza[0-9A-Za-z_-]{30,}$/ },
  { family: "GitLab token", pattern: /^glpat-[A-Za-z0-9_-]{20,}$/ },
];

const SECRET_KEY_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)/i;

/** True when the value is an indirection, not a literal secret:
 * "${VAR}", "$VAR", "%VAR%", or empty. */
function isEnvReference(value: string): boolean {
  return value === "" || /^\$\{[^}]+\}$/.test(value) || /^\$[A-Za-z_][A-Za-z0-9_]*$/.test(value) || /^%[^%]+%$/.test(value);
}

export function classifySecret(key: string, value: string): string | null {
  if (isEnvReference(value)) return null;
  for (const { family, pattern } of SECRET_VALUE_PATTERNS) {
    if (pattern.test(value)) return family;
  }
  if (SECRET_KEY_NAME.test(key) && value.length >= 8) return "credential-named variable with a literal value";
  return null;
}

export interface SecretHit {
  /** Where the secret is, enough to fix it without printing it. */
  label: string;
  family: string;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Secret-bearing arguments, by flag name or as a positional value. */
export function argSecrets(args: string[]): SecretHit[] {
  const hits: SecretHit[] = [];
  for (const arg of args) {
    const eq = arg.indexOf("=");
    const key = eq > 0 ? arg.slice(0, eq) : "";
    const value = eq > 0 ? arg.slice(eq + 1) : arg;
    const family = classifySecret(key.replace(/^-+/, ""), value);
    if (family) hits.push({ label: eq > 0 ? key : "(positional value)", family });
  }
  return hits;
}

/** Secret-bearing URL parts: userinfo password and credential-named query values. */
export function urlSecrets(url: string): SecretHit[] {
  const hits: SecretHit[] = [];
  const userinfo = url.match(/\/\/([^/@:]+):([^@/]+)@/);
  if (userinfo && !isEnvReference(userinfo[2])) {
    hits.push({ label: "url userinfo", family: "URL password" });
  }
  const query = url.match(/\?([^#]*)/);
  if (query) {
    for (const pair of query[1].split("&")) {
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const key = decode(pair.slice(0, eq));
      const value = decode(pair.slice(eq + 1));
      const family = classifySecret(key, value);
      if (family) hits.push({ label: `url query ${key}`, family });
    }
  }
  return hits;
}

export function redactArg(arg: string): string {
  if (argSecrets([arg]).length === 0) return arg;
  const eq = arg.indexOf("=");
  return eq > 0 ? `${arg.slice(0, eq)}=***` : "***";
}

export function redactArgs(args: string[]): string[] {
  return args.map(redactArg);
}

export function redactUrl(url: string): string {
  let out = url.replace(/\/\/([^/@:]+):([^@/]+)@/, "//$1:***@");
  out = out.replace(/([?&])([^=&#]+)=([^&#]*)/g, (match, sep: string, key: string, value: string) => {
    return classifySecret(decode(key), decode(value)) ? `${sep}${key}=***` : match;
  });
  return out;
}
