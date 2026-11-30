/**
 * File-level context for code warnings: the review tier, the official churn rank and the experimental
 * rank_v6 rank of the file that a warning sits in. Pure (no `vscode` import) so it can be unit tested.
 *
 * The rankings score whole files, never lines, so the text always says "file-level". It adds no new claim:
 * it repeats the two rankings the report already shows (churn official, rank_v6 experimental).
 */
import { reviewTier, type ReviewTier } from './csv';

export type FileContext = {
  tier: ReviewTier | null; churnRank?: number; churnTop?: boolean; mlRank?: number; mlTop?: boolean; topFactor?: string;
  health?: number; healthLevel?: string; hotspot?: boolean | null;
};
type Priority = Record<string, { rank: number; top: boolean }>;
type Ml = { files: Record<string, { rank: number; top: boolean; top_factor: string }> };
type Health = { files: Record<string, { score: number; level: string; hotspot: boolean | null }> };

const FACTOR: Record<string, string> = { churn: 'churn', executable_loc: 'code size', commits_365d: 'commits in the last year' };

export function fileContexts(priority: Priority | undefined, ml: Ml | undefined, health?: Health): Map<string, FileContext> {
  const result = new Map<string, FileContext>();
  for (const path of new Set([...Object.keys(priority ?? {}), ...Object.keys(ml?.files ?? {}), ...Object.keys(health?.files ?? {})])) {
    const p = priority?.[path], m = ml?.files[path], h = health?.files[path];
    result.set(path, { tier: priority && ml ? reviewTier(p?.top, m?.top) : null,
      churnRank: p?.rank, churnTop: p?.top, mlRank: m?.rank, mlTop: m?.top, topFactor: m?.top_factor,
      health: h?.score, healthLevel: h?.level, hotspot: h?.hotspot });
  }
  return result;
}

export function tierText(context: FileContext | undefined): string | undefined {
  if (!context?.tier) { return undefined; }
  if (context.tier === 1) { return 'Tier 1 (churn + ML agree)'; }
  if (context.tier === 2) { return context.churnTop ? 'Tier 2 (churn only)' : 'Tier 2 (ML only)'; }
  return 'Tier 3';
}

/** One line such as "File-level context: Tier 1 (churn + ML agree) · churn rank #2 · ML rank #3 (experimental) · main ML factor: code size". */
export function fileContextText(context: FileContext | undefined): string | undefined {
  if (!context || (context.churnRank === undefined && context.mlRank === undefined && context.health === undefined)) { return undefined; }
  const parts = [context.hotspot ? 'HOTSPOT (changes often, low code health)' : undefined, tierText(context),
    context.churnRank !== undefined ? `churn rank #${context.churnRank}${context.churnTop ? ' (top 20%)' : ''}` : undefined,
    context.mlRank !== undefined ? `ML rank #${context.mlRank} (experimental)` : undefined,
    context.topFactor ? `main ML factor: ${FACTOR[context.topFactor] ?? context.topFactor}` : undefined,
    context.health !== undefined ? `code health ${context.health.toFixed(1)}/10 (${context.healthLevel}, rule-based)` : undefined,
  ].filter((part): part is string => !!part);
  return `File-level context (ranks the whole file, not this line): ${parts.join(' · ')}`;
}

/** Tier 1 first, then 2, 3 and files without a tier; inside a tier the official churn order, then the path. */
export function byReviewTier<T extends { path: string }>(files: T[], contexts: Map<string, FileContext>): T[] {
  return [...files].sort((a, b) => {
    const x = contexts.get(a.path), y = contexts.get(b.path);
    return (x?.tier ?? 4) - (y?.tier ?? 4) || (x?.churnRank ?? Infinity) - (y?.churnRank ?? Infinity) || a.path.localeCompare(b.path);
  });
}
