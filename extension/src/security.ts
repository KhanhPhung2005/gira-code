import { SECURITY_LEVELS, type SecretItem, type SecurityItem, type SecurityLevel } from './client';

/** Security items shown in the editor: at or above the configured severity; test files only when asked. */
export function visibleSecurity(items: SecurityItem[], minimum: SecurityLevel, includeTests: boolean): SecurityItem[] {
  const limit = SECURITY_LEVELS.indexOf(minimum);
  return items.filter(i => SECURITY_LEVELS.indexOf(i.severity) <= (limit < 0 ? 1 : limit) && (includeTests || !i.test_file));
}

export function securityText(i: SecurityItem): string {
  return `Security (Bandit ${i.rule_id} ${i.rule_name}, ${i.severity} severity, ${i.confidence} confidence): ${i.message}` +
    `${i.cwe ? ` CWE-${i.cwe}.` : ''} A possible problem to check, not a confirmed vulnerability.`;
}

/** Secrets shown in the Problems panel: test files (often fake keys) only when asked. */
export function visibleSecrets(items: SecretItem[], includeTests: boolean): SecretItem[] {
  return items.filter(i => includeTests || !i.test_file);
}

export function secretText(i: SecretItem): string {
  return `Possible leaked secret: ${i.label} (${i.hint}). If it is real, revoke or rotate it now, remove it from the code and ` +
    'load it from an environment variable or a secret manager; it stays in the Git history until the history is rewritten.';
}
