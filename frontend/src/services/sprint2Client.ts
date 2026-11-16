import type { RepositoryState } from '../InspectorSetup';

export interface BackendScanFile {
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
  risk_score: null;
}

export interface BackendFunctionItem {
  file_path: string;
  qualified_name: string;
  start_line: number;
  end_line: number;
  raw_complexity: number | null;
  priority_percentile: number | null;
  function_policy_version?: string;
  eligibility?: string;
  reason?: string | null;
}

export interface BackendWarning {
  code?: string;
  message: string;
  file_path?: string | null;
  next_action?: string | null;
}

export interface BackendScanResult {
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
  files: BackendScanFile[];
  functions?: BackendFunctionItem[];
  warnings: BackendWarning[];
  pilot_scores?: Record<string, number>;
  demo?: boolean;
  workspace_path?: string;
}

const TOKEN_STORAGE_KEY = 'gira_session_token';

export function loadStoredToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveStoredToken(token: string): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
  }
}

async function apiJson<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const errObj = data && typeof data === 'object' ? (data as any).error : null;
    const code = errObj?.code || `HTTP_${response.status}`;
    const msg = errObj?.message || `Request failed (${response.status})`;
    const err = new Error(msg) as Error & { code?: string; status?: number };
    err.code = code;
    err.status = response.status;
    throw err;
  }
  return data as T;
}

export async function fetchRepositoryContext(token: string): Promise<RepositoryState> {
  const endpoint = '127.0.0.1:8765';
  if (!token.trim()) {
    return { status: 'missing_token', endpoint };
  }
  try {
    const health = await apiJson<{
      status: string;
      engine_mode: string;
      pilot_model_enabled?: boolean;
    }>('/api/v1/health', token);
    if (health.status !== 'ready' || health.engine_mode !== 'git-python-sprint2') {
      return { status: 'wrong_backend', endpoint };
    }

    const repo = await apiJson<{
      repository_id: string;
      root_path: string;
      full_commit_hash: string;
      branch: string | null;
      shallow: boolean;
      configuration: RepositoryState['configuration'];
      warnings: BackendWarning[];
    }>('/api/v1/repository', token);

    return {
      status: 'ready',
      endpoint,
      workspacePath: repo.root_path,
      rootPath: repo.root_path,
      branch: repo.branch,
      fullCommitHash: repo.full_commit_hash,
      shallow: repo.shallow,
      configuration: repo.configuration,
      warnings: repo.warnings,
      pilotModelEnabled: health.pilot_model_enabled === true,
    };
  } catch (err: any) {
    if (err?.status === 401 || err?.code === 'TOKEN_INVALID') {
      return { status: 'token_invalid', endpoint };
    }
    return { status: 'offline', endpoint };
  }
}

export async function runSprint2Scan(params: {
  token: string;
  revision: string;
  githubUrl?: string;
  onProgress: (message: string, percent: number | null) => void;
  signal: AbortSignal;
}): Promise<{ result: BackendScanResult; apiPrefix: string }> {
  const { token, revision, githubUrl, onProgress, signal } = params;
  let apiPrefix = '/api/v1';

  if (githubUrl && githubUrl.trim()) {
    onProgress('Cloning public GitHub repository...', 10);
    const imported = await apiJson<{ session_id: string; source_url: string }>(
      '/api/v1/github/repositories',
      token,
      { method: 'POST', body: JSON.stringify({ url: githubUrl.trim() }), signal }
    );
    apiPrefix = `/github/${imported.session_id}/api/v1`;
  }

  onProgress('Checking backend health and repository...', 20);
  const health = await apiJson<{ status: string; pilot_model_enabled?: boolean }>(
    `${apiPrefix}/health`,
    token,
    { signal }
  );
  const repo = await apiJson<{ repository_id: string; root_path: string }>(
    `${apiPrefix}/repository`,
    token,
    { signal }
  );

  onProgress('Submitting scan job...', 30);
  const accepted = await apiJson<{ scan_id: string; status: string; reused: boolean }>(
    `${apiPrefix}/scans`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        repository_id: repo.repository_id,
        revision: revision.trim() || 'HEAD',
        model_id: 'git-metrics-only',
        configuration_id: 'python-sprint2-v2',
        reuse_completed: true,
      }),
      signal,
    }
  );

  const scanRoute = `${apiPrefix}/scans/${accepted.scan_id}`;
  while (true) {
    if (signal.aborted) {
      throw new Error('Scan cancelled.');
    }
    const status = await apiJson<{
      status: string;
      progress_percent: number | null;
      processed_files: number;
      total_files: number | null;
      error?: { code?: string; message?: string };
    }>(scanRoute, token, { signal });

    const pct = status.progress_percent ?? (status.status === 'completed' ? 100 : 50);
    const detail = status.total_files != null ? ` (${status.processed_files}/${status.total_files} files)` : '';
    onProgress(`Status: ${status.status}${detail}`, pct);

    if (status.status === 'completed') break;
    if (status.status === 'failed' || status.status === 'timed_out') {
      throw new Error(status.error?.message || status.error?.code || 'Scan failed.');
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 750);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('Scan cancelled.'));
      }, { once: true });
    });
  }

  onProgress('Loading report manifest...', 90);
  const manifest = await apiJson<BackendScanResult>(`${scanRoute}/result`, token, { signal });

  const allFunctions: BackendFunctionItem[] = [];
  let cursor: string | null = null;
  do {
    const query: string = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : '?limit=100';
    const page: {
      items: BackendFunctionItem[];
      next_cursor: string | null;
    } = await apiJson(`${scanRoute}/functions${query}`, token, { signal });
    allFunctions.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor !== null);

  let pilotScores: Record<string, number> | undefined;
  if (health.pilot_model_enabled) {
    try {
      const pilotRes = await apiJson<{
        scores: Array<{ path: string; pilot_score: number }>;
      }>(`${scanRoute}/pilot-scores`, token, { signal }).catch(() =>
        apiJson<{
          scores: Array<{ path: string; pilot_score: number }>;
        }>(`${scanRoute}/ranking?limit=500`, token, { signal })
      );
      pilotScores = {};
      for (const item of pilotRes.scores) {
        pilotScores[item.path] = item.pilot_score;
      }
    } catch {
      pilotScores = undefined;
    }
  }

  return {
    apiPrefix,
    result: {
      ...manifest,
      functions: allFunctions,
      pilot_scores: pilotScores,
      workspace_path: githubUrl?.trim() || repo.root_path,
    },
  };
}

export async function fetchSourceAtCommit(params: {
  token: string;
  apiPrefix: string;
  scanId: string;
  path: string;
}): Promise<string> {
  const res = await apiJson<{ content: string }>(
    `${params.apiPrefix}/scans/${params.scanId}/source?path=${encodeURIComponent(params.path)}`,
    params.token
  );
  return res.content;
}
