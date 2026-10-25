export interface HealthResponse {
  status: string;
  api_version: string;
  engine_mode: string;
}

export interface ReportWarning {
  code: string;
  severity: 'info' | 'warning' | 'error';
  scope: 'report' | 'file' | 'function';
  message: string;
  file_path?: string | null;
  function_key?: string | null;
  next_action?: string | null;
}

export interface FileMetric {
  path: string;
  added_lines: number;
  deleted_lines: number;
  churn: number;
  touching_commits: number;
  contributor_count: number;
  risk_score: number | null;
  risk_category?: 'High Priority' | 'Medium Priority' | 'Low Priority' | 'Unscored';
  past_bug_fixes?: number;
}

export interface FunctionMetric {
  name: string;
  qualified_name: string;
  source_location: string;
  start_line: number;
  end_line: number;
  loc: number;
  cyclomatic_complexity: number;
  complexity_level: 'Extreme' | 'High' | 'Moderate' | 'Low';
  priority_index: string;
  percentile: number;
  evidence_notes: string;
}

export interface ScanAccepted {
  scan_id: string;
  status: 'accepted' | 'completed';
  reused: boolean;
  full_commit_hash: string;
  status_url: string;
  result_url?: string | null;
}

export interface ScanStatus {
  scan_id: string;
  status: 'accepted' | 'running' | 'completed' | 'failed' | 'timed_out';
  phase?: string | null;
  progress_percent?: number | null;
  processed_files: number;
  total_files?: number | null;
  started_at?: string | null;
  warnings: ReportWarning[];
  error?: { code: string; message: string } | null;
}

export interface ScanResult {
  result_schema_version: string;
  feature_schema_version: string;
  scan_id: string;
  repository_id: string;
  revision: string;
  full_commit_hash: string;
  files: FileMetric[];
  warnings: ReportWarning[];
  functions?: FunctionMetric[];
}

const DEFAULT_REPO_ID = "5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f";

// Helper for session token
let sessionToken = "demo-session-token";
export const setSessionToken = (token: string) => {
  sessionToken = token;
};
export const getSessionToken = () => sessionToken;

// Figma standard mock data
export const FIGMA_MOCK_RESULT: ScanResult = {
  result_schema_version: "git-report-s1-v1",
  feature_schema_version: "file-git-v1-draft",
  scan_id: "a4f89d2-diag-sess-889a-0x4",
  repository_id: DEFAULT_REPO_ID,
  revision: "HEAD",
  full_commit_hash: "a4f89d23e198b10f2c4587df10b98216ef347c90",
  files: [
    {
      path: "services/payment_orchestrator.py",
      added_lines: 310,
      deleted_lines: 142,
      churn: 452,
      touching_commits: 14,
      contributor_count: 3,
      risk_score: 0.84,
      risk_category: "High Priority",
      past_bug_fixes: 3
    },
    {
      path: "core/order_processor.py",
      added_lines: 195,
      deleted_lines: 85,
      churn: 280,
      touching_commits: 9,
      contributor_count: 2,
      risk_score: 0.79,
      risk_category: "High Priority",
      past_bug_fixes: 2
    },
    {
      path: "api/v1/checkout.py",
      added_lines: 80,
      deleted_lines: 30,
      churn: 110,
      touching_commits: 5,
      contributor_count: 2,
      risk_score: 0.58,
      risk_category: "Medium Priority",
      past_bug_fixes: 0
    },
    {
      path: "utils/validators.py",
      added_lines: 18,
      deleted_lines: 6,
      churn: 24,
      touching_commits: 2,
      contributor_count: 1,
      risk_score: 0.22,
      risk_category: "Low Priority",
      past_bug_fixes: 0
    },
    {
      path: "tests/conftest.py",
      added_lines: 65,
      deleted_lines: 12,
      churn: 77,
      touching_commits: 3,
      contributor_count: 1,
      risk_score: null,
      risk_category: "Unscored",
      past_bug_fixes: 0
    }
  ],
  warnings: [
    {
      code: "DIRTY_WORKING_TREE",
      severity: "warning",
      scope: "report",
      message: "Working tree has 2 uncommitted changes (checkout.py, payment_orchestrator.py). Only pinned commit a4f89d2 is analyzed."
    }
  ],
  functions: [
    {
      name: "reconcile_transaction_state",
      qualified_name: "payment_orchestrator.reconcile_transaction_state",
      source_location: "lines 142-238",
      start_line: 142,
      end_line: 238,
      loc: 97,
      cyclomatic_complexity: 28,
      complexity_level: "Extreme",
      priority_index: "98th Percentile",
      percentile: 98,
      evidence_notes: "Deep nesting (depth 5), multiple rollback branches, 12 conditional gates"
    },
    {
      name: "calculate_tax_and_discounts",
      qualified_name: "order_processor.calculate_tax_and_discounts",
      source_location: "lines 65-120",
      start_line: 65,
      end_line: 120,
      loc: 56,
      cyclomatic_complexity: 19,
      complexity_level: "High",
      priority_index: "89th Percentile",
      percentile: 89,
      evidence_notes: "8 conditional branches, complex refund rule, multi-tier discount matrix"
    },
    {
      name: "validate_cart_payload",
      qualified_name: "checkout.validate_cart_payload",
      source_location: "lines 30-74",
      start_line: 30,
      end_line: 74,
      loc: 45,
      cyclomatic_complexity: 12,
      complexity_level: "Moderate",
      priority_index: "65th Percentile",
      percentile: 65,
      evidence_notes: "Multiple schema assertions, polymorphic payload validation"
    }
  ]
};

// API Services
export async function checkHealth(apiUrl = ""): Promise<HealthResponse> {
  const res = await fetch(`${apiUrl}/api/v1/health`, {
    headers: { Authorization: `Bearer ${sessionToken}` }
  });
  if (!res.ok) throw new Error(`Health check failed with status ${res.status}`);
  return res.json();
}

export async function submitScan(revision = "HEAD", apiUrl = ""): Promise<ScanAccepted> {
  const res = await fetch(`${apiUrl}/api/v1/scans`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${sessionToken}`
    },
    body: JSON.stringify({
      repository_id: DEFAULT_REPO_ID,
      revision: revision,
      model_id: "git-metrics-only",
      configuration_id: "python-mvp-v1",
      reuse_completed: true
    })
  });
  if (!res.ok) throw new Error(`Scan submit failed: HTTP ${res.status}`);
  return res.json();
}

export async function getScanStatus(scanId: string, apiUrl = ""): Promise<ScanStatus> {
  const res = await fetch(`${apiUrl}/api/v1/scans/${scanId}`, {
    headers: { Authorization: `Bearer ${sessionToken}` }
  });
  if (!res.ok) throw new Error(`Status check failed: HTTP ${res.status}`);
  return res.json();
}

export async function getScanResult(scanId: string, apiUrl = ""): Promise<ScanResult> {
  const res = await fetch(`${apiUrl}/api/v1/scans/${scanId}/result`, {
    headers: { Authorization: `Bearer ${sessionToken}` }
  });
  if (!res.ok) throw new Error(`Result fetch failed: HTTP ${res.status}`);
  return res.json();
}
