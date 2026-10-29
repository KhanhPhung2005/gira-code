import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export type Scenario = 'success' | 'empty' | 'failure';
export interface ScanResult {
  feature_schema_version?: string;
  configuration?: { lookback_days: number; history_policy: string; function_policy: string };
  scan_id: string;
  revision: string;
  full_commit_hash: string;
  files: Array<{
    path: string;
    added_lines: number | null;
    deleted_lines: number | null;
    churn: number | null;
    touching_commits: number | null;
    contributor_count: number | null;
    loc?: number | null;
    relative_churn?: number | null;
    change_frequency?: number | null;
    file_age_days?: number | null;
    recency_days?: number | null;
    missing_flags?: Record<string, string>;
    risk_score: number | null;
    functions: Array<{ qualified_name: string; start_line: number; end_line: number; raw_complexity: number | null }> | null;
  }>;
  warnings: Array<{ message: string }>;
}
export interface ScanStatus {
  scan_id: string;
  status: 'accepted' | 'running' | 'completed' | 'failed' | 'timed_out';
  warnings?: Array<{code: string; message: string}>;
  progress_percent?: number | null;
  processed_files?: number;
  total_files?: number | null;
  error?: { code: string; message: string } | null;
}

// Bundled backend fixtures, with a short delay to demonstrate the command lifecycle.
// No HTTP requests, Git operations, or analysis of the selected workspace occur here.
export async function scanStub(
  fixtureDirectory: string,
  scenario: Scenario,
  report: (status: ScanStatus) => void,
  pause: () => Promise<void> = () => new Promise(resolve => setTimeout(resolve, 350)),
): Promise<ScanResult> {
  async function fixture<T>(name: string): Promise<T> {
    return JSON.parse(await readFile(join(fixtureDirectory, `${name}.json`), 'utf8')) as T;
  }
  report(await fixture<ScanStatus>('accepted'));
  await pause();
  report(await fixture<ScanStatus>('status-running'));
  await pause();
  if (scenario === 'failure') {
    const failed = await fixture<ScanStatus>('status-failed');
    report(failed);
    throw new Error(`${failed.error?.code}: ${failed.error?.message}`);
  }
  const result = await fixture<ScanResult>(scenario === 'empty' ? 'result-empty' : 'result-success');
  const completed = await fixture<ScanStatus>('status-completed');
  report({ ...completed, progress_percent: 100, processed_files: result.files.length, total_files: result.files.length });
  return result;
}
