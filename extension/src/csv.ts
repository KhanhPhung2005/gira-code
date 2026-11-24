/**
 * PB11/PB17 CSV report. Pure (no `vscode` import) so it can be unit tested.
 *
 * One table, one row per record (`file`, `function`, `warning`) so it opens as a single sheet.
 * Every row repeats the scan identity and versions, so a copied row is still traceable.
 * RFC 4180 quoting, CRLF rows, UTF-8 BOM for Excel; text that a spreadsheet would run as a
 * formula (= + - @ tab CR) is prefixed with an apostrophe.
 */
export const CSV_SCHEMA = 'gira-report-csv-v4';
/** Review tiers: a display that combines the official churn top 20% with the experimental rank_v6 top 20%. */
export const REVIEW_TIER_POLICY = 'churn-top20-x-rank_v6-top20-tiers-v1';
export type ReviewTier = 1 | 2 | 3;

/**
 * Tier 1: both rankings put the file in their top 20% (review first). Tier 2: only one of them does.
 * Tier 3: neither. null when the file is not ranked by both (no ML ranking, or a test/docs/script file).
 * The tiers are a presentation of two existing rankings, not a validated model: churn stays the official order.
 * Same rule as frontend/src/explain.ts reviewTier().
 */
export function reviewTier(churnTop: boolean | undefined, mlTop: boolean | undefined): ReviewTier | null {
  if (churnTop === undefined || mlTop === undefined) { return null; }
  return churnTop && mlTop ? 1 : churnTop || mlTop ? 2 : 3;
}

export interface CsvFile {
  path: string; added_lines: number | null; deleted_lines: number | null; churn: number | null;
  touching_commits: number | null; contributor_count: number | null; loc?: number | null;
  relative_churn?: number | null; recency_days?: number | null; function_count?: number | null;
  max_complexity?: number | null; missing_flags?: Record<string, string>; risk_score?: number | null;
}
export interface CsvFunction {
  file_path: string; qualified_name: string; start_line: number; end_line: number;
  raw_complexity: number | null; priority_percentile: number | null; function_policy_version?: string;
  eligibility?: string; reason?: string | null;
}
export interface CsvInput {
  scan_id: string; revision: string; full_commit_hash: string; feature_schema_version?: string;
  result_schema_version?: string; configuration?: { history_policy?: string; function_policy?: string };
  history_complete?: boolean; demo?: boolean;
  files: CsvFile[]; functions?: CsvFunction[];
  warnings: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
  review_priority?: Record<string, { rank: number; top: boolean; warnings?: Array<{ code: string; reason: string }> }>;
  pilot_scores?: Record<string, number>;
  ml_ranking?: { model: string; files: Record<string, { rank: number; top: boolean; score: number }> };
  code_health?: { policy: string; files: Record<string, { score: number; level: string; hotspot: boolean | null }> };
}

export const CSV_COLUMNS = [
  'record_type', 'file_path', 'function_name', 'start_line', 'end_line',
  'review_rank', 'review_top20', 'ml_rank', 'ml_top20', 'ml_score', 'review_tier', 'code_health', 'code_health_level', 'hotspot', 'churn', 'added_lines', 'deleted_lines', 'touching_commits',
  'contributor_count', 'recency_days', 'loc', 'relative_churn', 'function_count', 'max_complexity',
  'raw_complexity', 'function_priority_percentile', 'pilot_score',
  'warning_code', 'warning_message', 'missing_flags',
  'scan_id', 'revision', 'full_commit_hash', 'data_source', 'feature_schema_version', 'result_schema_version',
  'history_policy', 'history_complete', 'file_priority_policy', 'ml_ranking_model', 'review_tier_policy', 'code_health_policy', 'function_priority_policy', 'csv_schema',
] as const;
type Column = typeof CSV_COLUMNS[number];
type Row = Partial<Record<Column, string | number | boolean | null | undefined>>;

const FORMULA = /^[=+\-@\t\r]/;

/** One RFC 4180 cell; strings are formula-neutralised, numbers are written as plain numbers. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) { return ''; }
  if (typeof value === 'number') { return Number.isFinite(value) ? String(value) : ''; }
  let text = typeof value === 'boolean' ? (value ? 'true' : 'false') : value;
  if (FORMULA.test(text)) { text = `'${text}`; }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const flags = (value: Record<string, string> | undefined) =>
  Object.entries(value ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('; ');

export function buildCsv(result: CsvInput): string {
  const base: Row = {
    scan_id: result.scan_id, revision: result.revision, full_commit_hash: result.full_commit_hash,
    data_source: result.demo ? 'sample' : 'git', feature_schema_version: result.feature_schema_version,
    result_schema_version: result.result_schema_version, history_policy: result.configuration?.history_policy,
    history_complete: result.history_complete,
    file_priority_policy: result.review_priority ? 'within_repo_top20_log_churn_v3' : undefined,
    ml_ranking_model: result.ml_ranking ? `${result.ml_ranking.model} (experimental)` : undefined,
    review_tier_policy: result.ml_ranking && result.review_priority ? REVIEW_TIER_POLICY : undefined,
    code_health_policy: result.code_health ? `${result.code_health.policy} (rule-based, not validated)` : undefined,
    function_priority_policy: (result.functions ?? []).some(fn => fn.priority_percentile != null) ? 'function-complexity-percentile-v1' : undefined,
    csv_schema: CSV_SCHEMA,
  };
  const priority = result.review_priority;
  const files = [...result.files].sort((a, b) =>
    (priority?.[a.path]?.rank ?? Infinity) - (priority?.[b.path]?.rank ?? Infinity) || (b.churn ?? -1) - (a.churn ?? -1) || a.path.localeCompare(b.path));
  const rows: Row[] = [];
  for (const file of files) {
    const p = priority?.[file.path];
    const ml = result.ml_ranking?.files[file.path];
    const health = result.code_health?.files[file.path];
    rows.push({ ...base, record_type: 'file', file_path: file.path, review_rank: p?.rank, review_top20: p ? p.top : undefined,
      ml_rank: ml?.rank, ml_top20: ml ? ml.top : undefined, ml_score: ml?.score, review_tier: reviewTier(p?.top, ml?.top),
      code_health: health?.score, code_health_level: health?.level, hotspot: health?.hotspot ?? undefined,
      churn: file.churn, added_lines: file.added_lines, deleted_lines: file.deleted_lines, touching_commits: file.touching_commits,
      contributor_count: file.contributor_count, recency_days: file.recency_days, loc: file.loc, relative_churn: file.relative_churn,
      function_count: file.function_count, max_complexity: file.max_complexity, pilot_score: result.pilot_scores?.[file.path],
      missing_flags: flags(file.missing_flags) });
    for (const warning of p?.warnings ?? []) {
      rows.push({ ...base, record_type: 'warning', file_path: file.path, warning_code: warning.code, warning_message: warning.reason });
    }
  }
  const functions = [...(result.functions ?? [])].sort((a, b) =>
    (b.priority_percentile ?? -1) - (a.priority_percentile ?? -1) || (b.raw_complexity ?? -1) - (a.raw_complexity ?? -1) ||
    a.file_path.localeCompare(b.file_path) || a.start_line - b.start_line);
  for (const fn of functions) {
    rows.push({ ...base, record_type: 'function', file_path: fn.file_path, function_name: fn.qualified_name,
      start_line: fn.start_line, end_line: fn.end_line, raw_complexity: fn.raw_complexity,
      function_priority_percentile: fn.priority_percentile,
      warning_message: fn.eligibility === 'ineligible' ? fn.reason ?? undefined : undefined });
  }
  for (const warning of result.warnings) {
    rows.push({ ...base, record_type: 'warning', file_path: warning.file_path ?? undefined, warning_code: warning.code ?? 'WARNING',
      warning_message: warning.next_action ? `${warning.message} ${warning.next_action}` : warning.message });
  }
  const lines = [CSV_COLUMNS.join(','), ...rows.map(row => CSV_COLUMNS.map(column => csvCell(row[column])).join(','))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** Safe default file name: gira_<repo>_<sha12>.csv */
export function csvFileName(repository: string, commit: string): string {
  const name = repository.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/\.{2,}/g, '_').replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '').slice(0, 60) || 'repo';
  return `gira_${name}_${commit.slice(0, 12)}.csv`;
}
