// PB09/PB23: plain-language reasons and warnings for the review-priority view. Pure helpers.
export type PriorityEvidence = { name: 'churn' | 'touching_commits' | 'contributor_count' | 'recency_days';
  value: number | null; share_exceeded: number | null; missing_reason: string | null };
export type PriorityWarning = { code: string; reason: string };
export type FilePriority = { rank: number; top: boolean; evidence?: PriorityEvidence[]; warnings?: PriorityWarning[] };

const pct = (share: number) => `${Math.round(share * 100)}%`;
const num = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 0 });

export function evidenceText(item: PriorityEvidence): string | null {
  if (item.value == null || item.share_exceeded == null) { return null; }
  const share = pct(item.share_exceeded);
  switch (item.name) {
    case 'churn': return `churn ${num(item.value)} lines, higher than ${share} of files`;
    case 'touching_commits': return `${num(item.value)} commits, more than ${share} of files`;
    case 'contributor_count': return `${num(item.value)} authors, more than ${share} of files`;
    case 'recency_days': return `changed ${num(item.value)} days ago, more recent than ${share} of files`;
  }
}

/** The ranking basis (churn) first, then supporting facts that stand out (top half of the scan). */
export function reasonSummary(priority: FilePriority | undefined): string[] {
  const facts = priority?.evidence ?? [];
  const churn = facts.find(f => f.name === 'churn');
  const others = facts.filter(f => f.name !== 'churn' && (f.share_exceeded ?? 0) >= 0.5);
  return [churn, ...others].filter((f): f is PriorityEvidence => !!f).map(evidenceText).filter((t): t is string => !!t);
}

export function warningText(warning: PriorityWarning): string {
  switch (warning.code) {
    case 'CHURN_MISSING_RANKED_AT_MEAN': return `Churn missing (${warning.reason}): the file is ranked at the repository average, so its rank is less reliable.`;
    case 'CHURN_NOT_DISCRIMINATIVE': return 'All files have equal churn: the order is by file name only.';
    case 'TIME_FEATURES_MISSING': return `Time information missing (${warning.reason}).`;
    default: return `${warning.code}: ${warning.reason}`;
  }
}

export const FUNCTION_TOP = 0.9;
export function functionPriorityText(percentile: number | null): string {
  if (percentile == null) { return '—'; }
  return percentile >= FUNCTION_TOP ? `Top 10% · ≥ ${pct(percentile)}` : `≥ ${pct(percentile)}`;
}

/**
 * Review tiers (churn-top20-x-rank_v6-top20-tiers-v1): 1 = both the official churn top 20% and the experimental
 * rank_v6 top 20% flag the file; 2 = only one does; 3 = neither; null = not ranked by both.
 * A presentation of two existing rankings, not a validated model. Same rule as extension/src/csv.ts reviewTier().
 */
export type ReviewTier = 1 | 2 | 3;
export function reviewTier(churnTop: boolean | undefined, mlTop: boolean | undefined): ReviewTier | null {
  if (churnTop === undefined || mlTop === undefined) { return null; }
  return churnTop && mlTop ? 1 : churnTop || mlTop ? 2 : 3;
}

export function reviewTierText(tier: ReviewTier | null, churnTop: boolean | undefined): string {
  if (tier === 1) { return 'Tier 1 · churn + ML agree'; }
  if (tier === 2) { return churnTop ? 'Tier 2 · churn only' : 'Tier 2 · ML only'; }
  return tier === 3 ? 'Tier 3' : '—';
}

/** Code Health (code-health-rules-v1): rule-based 1-10 maintainability score. Not a probability. */
export type HealthFinding = { rule_id: string; penalty: number; value: number; threshold: number; function: string | null; line: number | null };
export type FileHealth = { score: number; level: 'healthy' | 'warning' | 'alert'; hotspot: boolean | null; findings: HealthFinding[] };
export type CodeHealth = { policy: string; hotspot_policy: string | null; hotspots: number;
  files: Record<string, FileHealth>; unavailable: Record<string, string> };

export function healthFindingText(f: HealthFinding): string {
  const where = f.function ? `${f.function}${f.line ? ` (line ${f.line})` : ''}` : 'file';
  const minus = `−${f.penalty}`;
  switch (f.rule_id) {
    case 'COMPLEX_FUNCTION': return `${where}: complexity ${f.value} ≥ ${f.threshold} (${minus})`;
    case 'LONG_FUNCTION': return `${where}: ${f.value} lines ≥ ${f.threshold} (${minus})`;
    case 'DEEP_NESTING': return `${where}: nesting depth ${f.value} ≥ ${f.threshold} (${minus})`;
    case 'MANY_PARAMETERS': return `${where}: ${f.value} parameters ≥ ${f.threshold} (${minus})`;
    case 'LARGE_FILE': return `${f.value} executable lines ≥ ${f.threshold} (${minus})`;
    case 'MANY_COMPLEX_FUNCTIONS': return `${f.value} functions with complexity ≥ 10 (${minus})`;
    default: return `${f.rule_id} (${minus})`;
  }
}
