import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export type Scenario = 'success' | 'empty' | 'failure';
export interface FunctionAnalysis {
  function_analysis_status: 'not_run' | 'completed' | 'partial' | 'failed';
  reason: string | null;
  attempted_files: number; parsed_files: number; failed_files: number;
  syntax_error_files: number; skipped_files: number; total_functions: number;
}
export interface FunctionResult {
  file_path: string; qualified_name: string; definition_index: number;
  start_line: number; end_line: number; raw_complexity: number | null;
  priority_percentile: number | null; eligibility: 'eligible' | 'ineligible'; reason: string | null;
  function_policy_version: string;
  evidence: Array<{name: string; value: number; unit: string; definition_version: string;
    source_kind: string; source_revision: string; window: null}>;
}
export interface ScanResult {
  function_analysis?: FunctionAnalysis;
  functions?: FunctionResult[];
  feature_schema_version?: string;
  configuration?: { history_scope: 'all'; history_policy: string; function_policy: string };
  scan_id: string;
  revision: string;
  full_commit_hash: string;
  files: Array<{
    path: string;
    blob_id?: string;
    added_lines: number | null;
    deleted_lines: number | null;
    churn: number | null;
    touching_commits: number | null;
    contributor_count: number | null;
    loc?: number | null;
    executable_loc?: number | null;
    relative_churn?: number | null;
    change_frequency?: number | null;
    file_age_days?: number | null;
    recency_days?: number | null;
    missing_flags?: Record<string, string>;
    risk_score: number | null;
    function_count?: number | null;
    function_analysis_status?: string;
    functions?: Array<{ qualified_name: string; start_line: number; end_line: number; raw_complexity: number | null }> | null;
  }>;
  warnings: Array<{ message: string; code?: string; file_path?: string | null; next_action?: string | null }>;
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
