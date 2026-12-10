/**
 * CSV reports per role (gira-role-csv-v1). Pure (no `vscode` import) so it can be unit tested.
 *
 * The full export (csv.ts, gira-report-csv-v4) keeps every column for traceability. These exports are for people:
 * a short header block (what, which commit, how to read it), then one or two tables with plain column names,
 * sorted the way that role works through them.
 * - lead: one row per file, ordered by the official review priority, with the main concern in words.
 * - dev: functions to refactor (most complex first), then the security problems to fix.
 * - qa: files to test first (review priority order), then the functions that need the most test cases.
 */
import { csvCell, reviewTier, type CsvInput } from './csv';

export const ROLE_CSV_SCHEMA = 'gira-role-csv-v1';
export type CsvRole = 'lead' | 'dev' | 'qa' | 'full';
export const ROLE_TITLES: Record<CsvRole, string> = {
  lead: 'Tech lead / PM summary', dev: 'Developer: what to fix', qa: 'QA / Tester: what to test first', full: 'Full data (all columns)',
};

type Level = 'high' | 'medium' | 'low';
export interface RoleCsvInput extends CsvInput {
  security?: { items?: Array<{ path: string; line: number; rule_id: string; rule_name: string; severity: Level; message: string; test_file?: boolean }>;
    secrets?: { items?: Array<{ path: string; line: number; label: string; severity: 'high' | 'medium'; test_file?: boolean }> } } | { error: string };
}
export interface RoleCsvOptions { repository: string; complexityThreshold?: number }

type Cell = string | number | boolean | null | undefined;
const yes = (value: boolean | null | undefined) => value == null ? '' : value ? 'Yes' : 'No';
const topShare = (p: number | null) => p == null ? '' : `Top ${Math.max(1, Math.round((1 - p) * 100))}%`;
const tierName = (tier: number | null) => tier == null ? '' : `Tier ${tier}`;

function rowsOf(table: Cell[][]): string[] { return table.map(row => row.map(csvCell).join(',')); }

/** Per-file facts every role uses. */
function facts(result: RoleCsvInput) {
  const security = result.security && 'items' in result.security ? result.security : undefined;
  const issues = new Map<string, number>();
  for (const i of security?.items ?? []) { if (i.severity !== 'low' && !i.test_file) { issues.set(i.path, (issues.get(i.path) ?? 0) + 1); } }
  const secrets = new Map<string, number>();
  for (const s of security?.secrets?.items ?? []) { if (!s.test_file) { secrets.set(s.path, (secrets.get(s.path) ?? 0) + 1); } }
  const worst = new Map<string, { name: string; complexity: number }>();
  const counts = new Map<string, number>();
  for (const fn of result.functions ?? []) {
    counts.set(fn.file_path, (counts.get(fn.file_path) ?? 0) + 1);
    const current = worst.get(fn.file_path);
    if (fn.raw_complexity != null && (!current || fn.raw_complexity > current.complexity)) {
      worst.set(fn.file_path, { name: fn.qualified_name, complexity: fn.raw_complexity });
    }
  }
  const priority = result.review_priority;
  const ordered = [...result.files].sort((a, b) => (priority?.[a.path]?.rank ?? Infinity) - (priority?.[b.path]?.rank ?? Infinity) ||
    (b.churn ?? -1) - (a.churn ?? -1) || a.path.localeCompare(b.path));
  const tier = (path: string) => result.ml_ranking && priority ? reviewTier(priority[path]?.top, result.ml_ranking.files[path]?.top) : null;
  return { security, issues, secrets, worst, counts, ordered, tier };
}

/** One plain sentence: the most important reason to look at this file. */
export function mainConcern(input: { secrets: number; issues: number; hotspot: boolean | null | undefined; level?: string; top?: boolean }): string {
  const parts: string[] = [];
  if (input.secrets) { parts.push(`${input.secrets} leaked secret${input.secrets > 1 ? 's' : ''}`); }
  if (input.hotspot) { parts.push('Hotspot: changes often and hard to maintain'); }
  else if (input.level === 'alert') { parts.push('Low code health'); }
  else if (input.top) { parts.push('Changes often (top 20% churn)'); }
  if (input.issues) { parts.push(`${input.issues} security warning${input.issues > 1 ? 's' : ''}`); }
  return parts.join('; ');
}

export function buildRoleCsv(result: RoleCsvInput, role: Exclude<CsvRole, 'full'>, options: RoleCsvOptions): string {
  const threshold = options.complexityThreshold ?? 15;
  const f = facts(result);
  const priority = result.review_priority;
  const health = result.code_health?.files;
  const note: Record<typeof role, string> = {
    lead: 'Files in the order to review them. "Review first" = top 20% by change churn (evaluated on holdout v6). Code health is a rule-based 1-10 maintainability score. None of these is a defect probability.',
    dev: `Functions to refactor, most complex first ("Needs refactor" = complexity >= ${threshold}), then the security problems to fix. Complexity = decision points + 1.`,
    qa: 'Files to test first (most changed first), then the functions that need the most test cases. Minimum test cases = complexity, the number of independent paths through the function (basis path testing).',
  };
  const header: Cell[][] = [
    ['GIRA report', ROLE_TITLES[role]],
    ['Repository', options.repository],
    ['Commit', result.full_commit_hash],
    ['Revision', result.revision],
    ['Data', result.demo ? 'Sample data (not a real scan)' : 'Real Git scan'],
    ['How to read', note[role]],
    ['Format', ROLE_CSV_SCHEMA],
  ];
  const tables: Cell[][][] = [];
  if (role === 'lead') {
    tables.push([['Priority #', 'File', 'Review first', 'Review tier', 'Code health (1-10)', 'Health level', 'Hotspot',
      'Changed lines', 'Commits', 'Authors', 'Security warnings', 'Leaked secrets', 'Main concern'],
    ...f.ordered.map(file => {
      const p = priority?.[file.path], h = health?.[file.path];
      return [p?.rank, file.path, yes(p?.top), tierName(f.tier(file.path)), h?.score, h?.level, yes(h?.hotspot),
        file.churn, file.touching_commits, file.contributor_count, f.issues.get(file.path) ?? 0, f.secrets.get(file.path) ?? 0,
        mainConcern({ secrets: f.secrets.get(file.path) ?? 0, issues: f.issues.get(file.path) ?? 0, hotspot: h?.hotspot, level: h?.level, top: p?.top })];
    })]);
  }
  if (role === 'dev') {
    const functions = (result.functions ?? []).filter(fn => fn.raw_complexity != null)
      .sort((a, b) => (b.raw_complexity ?? 0) - (a.raw_complexity ?? 0) || a.file_path.localeCompare(b.file_path) || a.start_line - b.start_line);
    tables.push([['Function', 'File', 'Start line', 'End line', 'Length (lines)', 'Complexity', 'Complexity rank', 'Needs refactor',
      'File code health (1-10)', 'File hotspot'],
    ...functions.map(fn => [fn.qualified_name, fn.file_path, fn.start_line, fn.end_line, fn.end_line - fn.start_line + 1, fn.raw_complexity,
      topShare(fn.priority_percentile), yes((fn.raw_complexity ?? 0) >= threshold), health?.[fn.file_path]?.score, yes(health?.[fn.file_path]?.hotspot)])]);
    const order: Record<string, number> = { high: 0, medium: 1, low: 2 };
    const problems: Cell[][] = [
      ...(f.security?.secrets?.items ?? []).filter(s => !s.test_file).map(s => [s.severity, 'Leaked secret', s.path, s.line, s.label,
        'Revoke or rotate the key first, then move it to an environment variable or secret manager.']),
      ...(f.security?.items ?? []).filter(i => i.severity !== 'low' && !i.test_file)
        .sort((a, b) => order[a.severity] - order[b.severity] || a.path.localeCompare(b.path) || a.line - b.line)
        .map(i => [i.severity, `Bandit ${i.rule_id} ${i.rule_name}`, i.path, i.line, i.message, '']),
    ];
    tables.push([['Severity', 'Problem type', 'File', 'Line', 'Description', 'What to do'], ...problems]);
  }
  if (role === 'qa') {
    tables.push([['Test priority #', 'File', 'Test first', 'Review tier', 'Changed lines', 'Commits', 'Authors', 'Last changed (days ago)',
      'Functions', 'Most complex function', 'Its complexity', 'Code health (1-10)', 'Security warnings'],
    ...f.ordered.map(file => {
      const p = priority?.[file.path], worst = f.worst.get(file.path);
      return [p?.rank, file.path, yes(p?.top), tierName(f.tier(file.path)), file.churn, file.touching_commits, file.contributor_count,
        file.recency_days, f.counts.get(file.path) ?? file.function_count ?? 0, worst?.name, worst?.complexity, health?.[file.path]?.score,
        f.issues.get(file.path) ?? 0];
    })]);
    const functions = (result.functions ?? []).filter(fn => fn.raw_complexity != null &&
      (fn.raw_complexity >= threshold || (fn.priority_percentile ?? 0) >= 0.9))
      .sort((a, b) => (b.raw_complexity ?? 0) - (a.raw_complexity ?? 0) || a.file_path.localeCompare(b.file_path) || a.start_line - b.start_line);
    tables.push([['Function', 'File', 'Start line', 'End line', 'Complexity', 'Minimum test cases (basis paths)', 'File tested first'],
      ...functions.map(fn => [fn.qualified_name, fn.file_path, fn.start_line, fn.end_line, fn.raw_complexity, fn.raw_complexity,
        yes(priority?.[fn.file_path]?.top)])]);
  }
  const lines = [...rowsOf(header), ...tables.flatMap(table => ['', ...rowsOf(table)])];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** gira_<repo>_<sha12>_<role>.csv; the full export keeps the old name. */
export function roleCsvFileName(base: string, role: CsvRole): string {
  return role === 'full' ? base : base.replace(/\.csv$/, `_${role}.csv`);
}
