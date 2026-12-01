import type { RepositoryState } from '../InspectorSetup';
import type { CodeHealth, FilePriority } from '../explain';

export type TabKey = 'setup' | 'progress' | 'report' | 'inspection' | 'diagnostics' | 'labels';
export type RankingMode = 'churn' | 'ml' | 'tier' | 'hotspot';
export type CommitLabel = 'bugfix' | 'not_bugfix';

export type FileRow = {
  path: string;
  added_lines: number | null;
  deleted_lines: number | null;
  churn: number | null;
  touching_commits: number | null;
  contributor_count: number | null;
  loc?: number | null;
  relative_churn?: number | null;
  max_complexity?: number | null;
  function_count?: number | null;
  function_analysis_status?: string;
  missing_flags?: Record<string, string>;
};

export type FunctionRow = {
  file_path: string;
  qualified_name: string;
  start_line: number;
  end_line: number;
  raw_complexity: number | null;
  priority_percentile: number | null;
  function_policy_version?: string;
  eligibility?: string;
  reason?: string | null;
};

export type MlFeature = 'churn' | 'executable_loc' | 'commits_365d';

export type MlRanking = {
  model: string;
  flagged: number;
  total: number;
  unscored: string[];
  evidence: {
    recall_at_20pct: number;
    churn_recall_at_20pct: number;
    delta_ci95: [number, number];
    verdict: string;
  };
  files: Record<
    string,
    {
      rank: number;
      top: boolean;
      score: number;
      top_factor: MlFeature;
      features: Record<MlFeature, number | null>;
      contributions: Record<MlFeature, number>;
    }
  >;
};

export type ScanResult = {
  scan_id: string;
  revision: string;
  full_commit_hash: string;
  feature_schema_version?: string;
  result_schema_version?: string;
  snapshot_timestamp?: number;
  history_complete?: boolean;
  function_analysis?: {
    function_analysis_status: string;
    reason?: string | null;
    parsed_files: number;
    failed_files: number;
    skipped_files: number;
    total_functions: number;
  };
  files: FileRow[];
  functions?: FunctionRow[];
  warnings: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
  pilot_scores?: Record<string, number>;
  review_priority?: Record<string, FilePriority>;
  ml_ranking?: MlRanking;
  code_health?: CodeHealth;
  demo?: boolean;
  workspace_path?: string;
};

export type Candidate = {
  commit: string;
  subject: string;
  committed_at: number;
  reason: 'keyword' | 'random_sample';
  product_files_touched: number;
  files_preview: string[];
  label: CommitLabel | null;
  labeled_by: string | null;
};

export type Candidates = {
  github_repository: string | null;
  lookback_days: number;
  required: number;
  labeled: number;
  complete: boolean;
  commits: Candidate[];
};

export type Probability = {
  reproduction_h5: string;
  horizon_days: number;
  labels_used: number;
  product_files: number;
  excluded_files: number;
  repository_rate: {
    estimate: number;
    interval90: [number, number];
    past_quarter_rates: number[];
    missed_fix_rate: number;
  };
  files: Array<{
    path: string;
    churn: number | null;
    probability: number;
    interval90: [number, number];
  }>;
};

export type SourceFinding = {
  rule_id: string;
  severity: string;
  start_line: number;
  end_line: number;
  message: string;
};

export type ExportStatus = { ok: boolean; text: string };

export type HostMessage =
  | { command: 'workspace'; path: string }
  | { command: 'navigate'; tab: string; path?: string; line?: number }
  | ({ command: 'repository' } & RepositoryState)
  | { command: 'scanning'; revision: string }
  | { command: 'configuredRevision'; revision: string }
  | { command: 'progress'; message: string; percent: number | null }
  | { command: 'result'; result: ScanResult }
  | { command: 'source'; scanId: string; path: string; content: string; findings?: SourceFinding[] }
  | { command: 'sourceError'; scanId: string; path: string; message: string }
  | { command: 'error'; message: string }
  | { command: 'exportDone'; path: string; rows: number }
  | { command: 'exportError'; message: string }
  | { command: 'exportCancelled' }
  | { command: 'bugfixCandidates'; scanId: string; candidates: Candidates }
  | { command: 'labelsError'; scanId?: string; message: string }
  | { command: 'labelSaved'; scanId: string; commit: string; label: CommitLabel | null; labeled_by: string }
  | { command: 'labelError'; commit: string; message: string }
  | { command: 'defectProbability'; scanId: string; probability: Probability }
  | { command: 'defectProbabilityError'; scanId: string; code: string; message: string; details: Record<string, unknown> };

const ML_LABEL: Record<MlFeature, string> = {
  churn: 'churn',
  executable_loc: 'code size',
  commits_365d: 'commits in the last year',
};

export const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
export const metric = (value: number | null | undefined) => (value == null ? '—' : value.toLocaleString('en-US'));
export const mlWhy = (item: MlRanking['files'][string]) =>
  (Object.keys(ML_LABEL) as MlFeature[])
    .sort((a, b) => item.contributions[b] - item.contributions[a])
    .map((name) => `${ML_LABEL[name]} ${item.features[name] == null ? '—' : item.features[name]!.toLocaleString('en-US')}`)
    .join(' · ');
