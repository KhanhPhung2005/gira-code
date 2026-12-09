import { realpath } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { ScanResult, ScanStatus, FunctionAnalysis, FunctionResult } from './stub';

export class ServiceError extends Error {
  constructor(public readonly code: string, public readonly context?: string) { super(code); }
}
export function explainError(error: unknown): string {
  const code = error instanceof ServiceError ? error.code : 'CONNECTION_FAILED';
  const messages: Record<string, string> = {
    GITHUB_IMPORT_UNAVAILABLE: 'The running backend has no GitHub import API. Run "GIRA: Restart Backend" to start the bundled backend.',
    GITHUB_URL_INVALID: 'Enter a URL like https://github.com/owner/repo.',
    GITHUB_IMPORT_FAILED: 'Could not download the public repository from GitHub. Check the URL, the network and Git on the backend machine.',
    RESCAN_REQUIRED: 'This report uses an older version. Run a new scan.',
    INVALID_CURSOR: 'The function page is no longer valid. Run a scan to reload the report.',
    TOKEN_INVALID: 'Invalid token. Run "GIRA: Set Session Token" and enter the backend token.',
    WORKSPACE_NOT_GIT: 'The folder served by the backend is not a Git repository.',
    REPOSITORY_MISMATCH: 'The workspace does not match the backend repository. Open the Git root, or start the backend with --repository pointing at this folder.',
    REVISION_INVALID: 'The revision does not exist or the repository has no commits. Check gira.revision.',
    VALIDATION_ERROR: 'Invalid request. Check the revision and the backend version.',
    WORKER_FAILED: 'Backend extraction failed. Check the backend log and scan again.',
    SCAN_NOT_FOUND: 'The scan no longer exists; the backend may have restarted. Scan again.',
    RESULT_NOT_READY: 'The result is not ready yet. Try scanning again.',
    REQUEST_TIMEOUT: 'The backend responded too slowly. Check the service and try again.',
    SCAN_TIMEOUT: 'Timed out waiting for the result. The backend may still be scanning.',
    CANCELLED: 'Stopped waiting for the result. The backend may still be scanning.',
    INVALID_RESPONSE: 'The backend response does not match the GIRA contract. Check the service version.',
    INVALID_CONFIG: 'Invalid configuration. The backend must use http://127.0.0.1:<port> and timeouts must be greater than 0.',
    CONNECTION_FAILED: 'Cannot connect to the backend. Check that the local service is running and the port is correct.',
    SCAN_BUSY: 'A scan is already running for this repository. Wait for it to finish and try again.',
    SCAN_INTERRUPTED: 'The service stopped before the scan finished. Start a new scan.',
    HISTORY_LIMIT: 'History exceeds the configured limit. Check max_commits in the backend configuration.',
    SOURCE_LIMIT: 'Total source size exceeds the configured limit.',
    FILE_LIMIT: 'The number of Python files exceeds the configured limit.',
    GIT_READ_FAILED: 'Could not read Git objects/history. Check that the repository data is complete.',
  };
  const message = messages[code] ?? 'The backend returned an error. Check the service and try again.';
  return error instanceof ServiceError && error.context ? message + ' [' + error.context + ']' : message;
}
export function normalizeEndpoint(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) { throw new Error(); }
    return url.origin;
  } catch { throw new ServiceError('INVALID_CONFIG'); }
}
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const sha = (v: unknown): v is string => typeof v === 'string' && /^([0-9a-f]{40}|[0-9a-f]{64})$/.test(v);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
function requireValid(condition: unknown): asserts condition { if (!condition) { throw new ServiceError('INVALID_RESPONSE'); } }
/** GIRA has no risk score: a payload that still carries one, or claims one is enabled, is rejected. */
const noScoreClaim = (v: Record<string, any>): boolean => !('risk_score' in v) && !('official_risk_score_enabled' in v);
function warnings(value: unknown): asserts value is Array<{code: string; message: string}> {
  requireValid(Array.isArray(value) && value.every(w => object(w) && typeof w.code === 'string' && typeof w.message === 'string' &&
    (w.file_path == null || typeof w.file_path === 'string') && (w.next_action == null || typeof w.next_action === 'string')));
}
export function parseStatus(value: unknown, id: string): ScanStatus {
  requireValid(object(value) && value.scan_id === id &&
    ['accepted', 'running', 'completed', 'failed', 'timed_out'].includes(value.status) && count(value.processed_files) &&
    (value.total_files === null || (count(value.total_files) && value.processed_files <= value.total_files)) &&
    (value.progress_percent === null || (typeof value.progress_percent === 'number' && Number.isFinite(value.progress_percent) && value.progress_percent >= 0 && value.progress_percent <= 100)));
  warnings(value.warnings);
  if (['failed', 'timed_out'].includes(value.status)) { requireValid(object(value.error) && typeof value.error.code === 'string'); }
  return value as unknown as ScanStatus;
}
export function parseResult(value: unknown, id: string, repositoryId: string, hash: string): ScanResult {
  requireValid(object(value) && value.result_schema_version === 'git-report-s1-v1' && value.feature_schema_version === 'file-git-v1-draft' &&
    value.scan_id === id && value.repository_id === repositoryId && value.full_commit_hash === hash && typeof value.revision === 'string' && Array.isArray(value.files));
  warnings(value.warnings);
  for (const file of value.files) {
    requireValid(object(file) && typeof file.path === 'string' && file.path.length > 0 && !file.path.startsWith('/') && !/[\\:]/.test(file.path) && !file.path.split('/').includes('..') &&
      ['added_lines', 'deleted_lines', 'churn', 'touching_commits', 'contributor_count'].every(key => count(file[key])) &&
      file.churn === file.added_lines + file.deleted_lines && noScoreClaim(file) && file.functions === null);
  }
  return value as unknown as ScanResult;
}
export interface ClientOptions {
  endpoint: string; token: string; requestTimeoutMs: number; scanTimeoutMs: number; pollIntervalMs: number;
  apiVersion?: 'v1' | 'v2'; githubUrl?: string; githubSessionId?: string;
}
export function parseSprint2Result(value: unknown, id: string, repositoryId: string, hash: string): ScanResult {
  requireValid(object(value) && value.result_schema_version === 'git-report-s2-v3' && value.feature_schema_version === 'file-python-s2-v4' &&
    value.scan_id === id && value.repository_id === repositoryId && value.full_commit_hash === hash && typeof value.revision === 'string' && Array.isArray(value.files) &&
    object(value.configuration) && value.configuration.history_scope === 'all' &&
    typeof value.configuration.history_policy === 'string' && typeof value.configuration.function_policy === 'string');
  warnings(value.warnings);
  const integers = ['added_lines', 'deleted_lines', 'churn', 'touching_commits', 'contributor_count', 'loc', 'executable_loc', 'function_count', 'max_complexity'];
  const decimals = ['relative_churn', 'change_frequency', 'file_age_days', 'recency_days'];
  for (const file of value.files) {
    requireValid(object(file) && typeof file.path === 'string' && file.path.length > 0 && !file.path.startsWith('/') && !/[\\:]/.test(file.path) && !file.path.split('/').includes('..') &&
      object(file.missing_flags) && noScoreClaim(file) && Array.isArray(file.functions));
    for (const key of [...integers, ...decimals]) {
      const metric = file[key];
      requireValid(metric === null ? typeof file.missing_flags[key] === 'string' :
        (integers.includes(key) ? count(metric) : typeof metric === 'number' && Number.isFinite(metric) && metric >= 0) && !(key in file.missing_flags));
    }
    requireValid(file.churn === null || file.churn === file.added_lines + file.deleted_lines);
    requireValid(file.relative_churn === null || (file.executable_loc > 0 && file.added_lines !== null &&
      Math.abs(file.relative_churn - file.added_lines / file.executable_loc) <= 1e-12));
    requireValid(file.executable_loc !== 0 || (file.relative_churn === null && file.missing_flags.relative_churn === 'ZERO_EXECUTABLE_LOC'));
    requireValid(Object.values(file.missing_flags).every(reason => typeof reason === 'string'));
    for (const fn of file.functions) {
      requireValid(object(fn) && typeof fn.qualified_name === 'string' && count(fn.start_line) && fn.start_line >= 1 && count(fn.end_line) && fn.end_line >= fn.start_line &&
        count(fn.raw_complexity) && fn.raw_complexity >= 1 && fn.file_path === file.path);
    }
  }
  return value as unknown as ScanResult;
}
export interface Update { message: string; status?: ScanStatus; githubSessionId?: string }
export async function scanService(options: ClientOptions, workspacePath: string, revision: string,
  report: (update: Update) => void, signal: AbortSignal): Promise<ScanResult> {
  const endpoint = normalizeEndpoint(options.endpoint);
  const version = options.apiVersion ?? 'v1';
  if (!['v1', 'v2'].includes(version)) { throw new ServiceError('INVALID_CONFIG'); }
  let prefix = `/api/${version}`;
  if (![options.requestTimeoutMs, options.scanTimeoutMs, options.pollIntervalMs].every(v => Number.isFinite(v) && v > 0 && v <= 2147483647)) {
    throw new ServiceError('INVALID_CONFIG');
  }
  const controller = new AbortController();
  const abort = () => controller.abort(new ServiceError('CANCELLED'));
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) { abort(); }
  const deadline = setTimeout(() => controller.abort(new ServiceError('SCAN_TIMEOUT')), options.scanTimeoutMs);
  async function request(route: string, body?: unknown, timeoutMs = options.requestTimeoutMs): Promise<any> {
    controller.signal.throwIfAborted();
    const current = new AbortController();
    const stop = () => current.abort(controller.signal.reason);
    controller.signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => current.abort(new ServiceError('REQUEST_TIMEOUT')), timeoutMs);
    try {
      const response = await fetch(endpoint + route, {
        method: body ? 'POST' : 'GET', redirect: 'error', signal: current.signal,
        headers: { Authorization: `Bearer ${options.token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const context = `${response.status} ${route.split('?')[0]}`;
      if (route === '/api/v1/github/repositories' && [404, 405].includes(response.status)) {
        throw new ServiceError('GITHUB_IMPORT_UNAVAILABLE', context);
      }
      const data: unknown = await response.json().catch(() => { throw new ServiceError('INVALID_RESPONSE', context + '; expected JSON'); });
      if (!response.ok) {
        throw new ServiceError(object(data) && object(data.error) && typeof data.error.code === 'string' ? data.error.code : 'INVALID_RESPONSE', context);
      }
      return data;
    } catch (error) {
      if (current.signal.aborted) { throw current.signal.reason; }
      throw error instanceof ServiceError ? error : new ServiceError('CONNECTION_FAILED');
    } finally { clearTimeout(timer); controller.signal.removeEventListener('abort', stop); }
  }
  try {
    if (options.githubUrl) {
      report({ message: 'Downloading the GitHub repository…' });
      const imported = await request('/api/v1/github/repositories', { url: options.githubUrl }, 610000);
      if (!(object(imported) && typeof imported.session_id === 'string' && /^[a-f0-9]{32}$/.test(imported.session_id))) {
        throw new ServiceError('INVALID_RESPONSE', 'POST /api/v1/github/repositories; session_id must contain 32 hexadecimal characters');
      }
      prefix = `/github/${imported.session_id}/api/${version}`;
      report({ message: 'GitHub repository downloaded.', githubSessionId: imported.session_id });
    }
    report({ message: 'Connecting to the backend…' });
    const health = await request(`${prefix}/health`);
    requireValid(health?.status === 'ready' && health.api_version === version && (health.engine_mode === 'git-python-sprint2' || (version === 'v1' && health.engine_mode === 'git-metrics-prototype')));
    const sprint2 = health.engine_mode === 'git-python-sprint2';
    report({ message: 'Checking the repository…' });
    const repository = await request(`${prefix}/repository`);
    requireValid(object(repository) && uuid(repository.repository_id) && typeof repository.root_path === 'string');
    warnings(repository.warnings);
    for (const warning of repository.warnings) { report({ message: warning.message }); }
    if (!options.githubUrl) {
    let selected: string, bound: string;
    try { [selected, bound] = await Promise.all([realpath(workspacePath), realpath(repository.root_path)]); }
    catch { throw new ServiceError('REPOSITORY_MISMATCH'); }
    if (process.platform === 'win32') { selected = selected.toLowerCase(); bound = bound.toLowerCase(); }
    if (selected !== bound) { throw new ServiceError('REPOSITORY_MISMATCH'); }
    }
    report({ message: 'Repository OK. Checking the revision and sending the request…' });
    const accepted = await request(`${prefix}/scans`, { repository_id: repository.repository_id, revision,
      model_id: 'git-metrics-only', configuration_id: sprint2 ? 'python-sprint2-v2' : 'python-mvp-v1', reuse_completed: true });
    requireValid(object(accepted) && uuid(accepted.scan_id) && sha(accepted.full_commit_hash) &&
      ((accepted.status === 'accepted' && accepted.reused === false) || (accepted.status === 'completed' && accepted.reused === true)));
    // Construct routes locally; never forward the bearer token to response-provided URLs.
    const route = `${prefix}/scans/${accepted.scan_id}`;
    if (accepted.reused) { report({ message: 'Loading the existing result for this commit…' }); }
    else { report({ message: 'Scan request accepted.' }); }
    while (true) {
      const status = parseStatus(await request(route), accepted.scan_id);
      if (sprint2 && version === 'v1' && status.status === 'completed') {
        report({ message: 'Extraction complete. Loading the report and functions…' });
      } else { report({ message: progressMessage(status), status }); }
      if (status.status === 'completed') { break; }
      if (status.status === 'failed' || status.status === 'timed_out') { throw new ServiceError(status.error?.code ?? 'WORKER_FAILED'); }
      try { await delay(options.pollIntervalMs, undefined, { signal: controller.signal }); }
      catch { throw controller.signal.reason; }
    }
    const separateFunctions = sprint2 && version === 'v1';
    const parse = separateFunctions ? parseManifest : sprint2 ? parseSprint2Result : parseResult;
    const result = parse(await request(`${route}/result`), accepted.scan_id, repository.repository_id, accepted.full_commit_hash);
    if (separateFunctions) {
      const items: FunctionResult[] = [];
      const seenCursors = new Set<string>(), seenFunctions = new Set<string>();
      const filePaths = new Set(result.files.map(file => file.path));
      let cursor: string | null = null;
      do {
        report({ message: `Loading functions: ${items.length}/${result.function_analysis!.total_functions}…` });
        const page = parseFunctionPage(await request(`${route}/functions?limit=100${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`),
          result.scan_id, result.full_commit_hash, result.function_analysis!, filePaths);
        requireValid(page.items.length <= 100);
        for (const fn of page.items) {
          const key = JSON.stringify([fn.file_path, fn.qualified_name, fn.definition_index]);
          requireValid(!seenFunctions.has(key)); seenFunctions.add(key); items.push(fn);
        }
        requireValid(items.length <= result.function_analysis!.total_functions);
        cursor = page.next_cursor;
        if (cursor !== null) {
          requireValid(page.items.length > 0 && items.length < result.function_analysis!.total_functions && !seenCursors.has(cursor));
          seenCursors.add(cursor);
        }
        for (const warning of page.warnings) {
          if (!result.warnings.some(existing => JSON.stringify(existing) === JSON.stringify(warning))) result.warnings.push(warning);
        }
      } while (cursor !== null);
      requireValid(items.length === result.function_analysis!.total_functions);
      for (const file of result.files) {
        requireValid(items.filter(fn => fn.file_path === file.path).length === (file.function_count ?? 0));
      }
      result.functions = items;
      report({ message: `Loaded ${items.length} functions.` });
    }
    controller.signal.throwIfAborted();
    return result;
  } finally { clearTimeout(deadline); signal.removeEventListener('abort', abort); }
}
export function progressMessage(status: ScanStatus): string {
  const title = { accepted: 'Request accepted', running: 'Extracting Git data…', completed: 'Scan complete', failed: 'Scan failed', timed_out: 'Scan timed out' }[status.status];
  const percent = status.progress_percent == null ? '' : ` ${status.progress_percent}%`;
  const files = status.total_files == null ? '' : ` (${status.processed_files}/${status.total_files} files)`;
  const dirty = status.warnings?.some(w => w.code === 'DIRTY_WORKING_TREE') ? ' — Uncommitted changes exist; only the selected commit is analyzed.' : '';
  return title + percent + files + dirty;
}

/** Optional, separate pilot score. Never shown as a defect probability. */
export async function fetchPilotScores(options: ClientOptions, scanId: string, paths: string[]):
  Promise<Record<string, number> | undefined> {
  const endpoint = normalizeEndpoint(options.endpoint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.requestTimeoutMs);
  try {
    if (options.githubSessionId && !/^[a-f0-9]{32}$/.test(options.githubSessionId)) { return undefined; }
    const prefix = options.githubSessionId ? `/github/${options.githubSessionId}` : '';
    const response = await fetch(`${endpoint}${prefix}/api/v1/scans/${scanId}/pilot-scores`, {
      headers: { Authorization: `Bearer ${options.token}` }, redirect: 'error', signal: controller.signal,
    });
    if (response.status === 404 || response.status === 409) { return undefined; }
    if (!response.ok) { return undefined; }
    const value: unknown = await response.json();
    requireValid(object(value) && value.scan_id === scanId && value.status === 'pilot_not_validated' &&
      value.feature_schema_version === 'file-python-s2-v4' && Array.isArray(value.scores));
    const allowed = new Set(paths);
    const scores: Record<string, number> = Object.create(null);
    for (const item of value.scores) {
      requireValid(object(item) && typeof item.path === 'string' && allowed.has(item.path) &&
        !(item.path in scores) && typeof item.pilot_score === 'number' &&
        Number.isFinite(item.pilot_score) && item.pilot_score >= 0 && item.pilot_score <= 1);
      scores[item.path] = item.pilot_score;
    }
    requireValid(Object.keys(scores).length === paths.length);
    return scores;
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}


/** Within-scan review priority (top 20% by within-repo churn, evaluated on holdout v6). Never a probability. */
export interface PriorityEvidence { name: 'churn' | 'touching_commits' | 'contributor_count' | 'recency_days';
  value: number | null; share_exceeded: number | null; missing_reason: string | null }
export interface PriorityWarning { code: string; reason: string }
export type ReviewPriority = Record<string, { rank: number; top: boolean; evidence: PriorityEvidence[]; warnings: PriorityWarning[] }>;
const evidenceNames = new Set(['churn', 'touching_commits', 'contributor_count', 'recency_days']);
function parseEvidence(value: unknown): PriorityEvidence[] {
  if (value === undefined) { return []; }  // older backend: rank only
  requireValid(Array.isArray(value) && value.length <= 8);
  return (value as unknown[]).map(item => {
    requireValid(object(item) && typeof item.name === 'string' && evidenceNames.has(item.name) &&
      (item.value === null || (typeof item.value === 'number' && Number.isFinite(item.value) && item.value >= 0)) &&
      (item.share_exceeded === null || (typeof item.share_exceeded === 'number' && item.share_exceeded >= 0 && item.share_exceeded <= 1)) &&
      (item.missing_reason === null || (typeof item.missing_reason === 'string' && item.missing_reason.length <= 100)) &&
      (item.value === null) === (item.share_exceeded === null));
    return { name: item.name, value: item.value, share_exceeded: item.share_exceeded, missing_reason: item.missing_reason } as PriorityEvidence;
  });
}
function parsePriorityWarnings(value: unknown): PriorityWarning[] {
  if (value === undefined) { return []; }
  requireValid(Array.isArray(value) && value.length <= 8);
  return (value as unknown[]).map(item => {
    requireValid(object(item) && typeof item.code === 'string' && /^[A-Z_]{1,64}$/.test(item.code) &&
      typeof item.reason === 'string' && item.reason.length <= 100);
    return { code: item.code as string, reason: item.reason as string };
  });
}
export async function fetchReviewPriority(options: ClientOptions, scanId: string, paths: string[]):
  Promise<ReviewPriority | undefined> {
  const endpoint = normalizeEndpoint(options.endpoint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.requestTimeoutMs);
  try {
    if (options.githubSessionId && !/^[a-f0-9]{32}$/.test(options.githubSessionId)) { return undefined; }
    const prefix = options.githubSessionId ? `/github/${options.githubSessionId}` : '';
    const response = await fetch(`${endpoint}${prefix}/api/v1/scans/${scanId}/review-priority`, {
      headers: { Authorization: `Bearer ${options.token}` }, redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) { return undefined; }
    const value: unknown = await response.json();
    requireValid(object(value) && value.scan_id === scanId && value.status === 'evaluated_ranking_holdout_v6' &&
      value.policy === 'within_repo_top20_log_churn_v3' && noScoreClaim(value) &&
      value.probability_available === false && Array.isArray(value.files) && typeof value.flagged === 'number');
    const allowed = new Set(paths);
    const result: ReviewPriority = Object.create(null);
    let top = 0;
    for (const item of value.files as unknown[]) {
      requireValid(object(item) && typeof item.path === 'string' && allowed.has(item.path) && !(item.path in result) &&
        Number.isInteger(item.rank) && (item.rank as number) >= 1 && (item.priority === 'top' || item.priority === 'normal'));
      result[item.path as string] = { rank: item.rank as number, top: item.priority === 'top',
        evidence: parseEvidence(item.evidence), warnings: parsePriorityWarnings(item.warnings) };
      if (item.priority === 'top') { top += 1; }
    }
    requireValid(Object.keys(result).length === paths.length && top === value.flagged);
    return result;
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

/** Path A: experimental ML ranking with the frozen rank_v6 model. Shown next to the churn ranking, never instead of it. */
export const ML_FEATURES = ['churn', 'executable_loc', 'commits_365d'] as const;
export type MlFeature = typeof ML_FEATURES[number];
export type MlRanking = {
  model: string; model_sha256: string; flagged: number; total: number;
  evidence: { recall_at_20pct: number; churn_recall_at_20pct: number; delta_ci95: [number, number]; verdict: string };
  files: Record<string, { rank: number; top: boolean; score: number; top_factor: MlFeature;
    features: Record<MlFeature, number | null>; contributions: Record<MlFeature, number> }>;
  unscored: string[];
};
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
export async function fetchMlRanking(options: ClientOptions, scanId: string, paths: string[]): Promise<MlRanking | undefined> {
  const endpoint = normalizeEndpoint(options.endpoint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.requestTimeoutMs);
  try {
    if (options.githubSessionId && !/^[a-f0-9]{32}$/.test(options.githubSessionId)) { return undefined; }
    const prefix = options.githubSessionId ? `/github/${options.githubSessionId}` : '';
    const response = await fetch(`${endpoint}${prefix}/api/v1/scans/${scanId}/ml-ranking`, {
      headers: { Authorization: `Bearer ${options.token}` }, redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) { return undefined; }
    const v: unknown = await response.json();
    requireValid(object(v) && v.scan_id === scanId && v.status === 'experimental_ml_ranking' && v.official === false &&
      noScoreClaim(v) && v.model === 'gira-rank-v6' && typeof v.model_sha256 === 'string' &&
      /^[0-9a-f]{64}$/.test(v.model_sha256) && Array.isArray(v.files) && Array.isArray(v.unscored_files) &&
      Number.isSafeInteger(v.flagged) && Number.isSafeInteger(v.total) && v.total === v.files.length && object(v.evidence) &&
      finite(v.evidence.recall_at_20pct) && finite(v.evidence.churn_recall_at_20pct) && Array.isArray(v.evidence.delta_ci95) &&
      v.evidence.delta_ci95.length === 2 && v.evidence.delta_ci95.every(finite) && typeof v.evidence.verdict === 'string');
    const allowed = new Set(paths);
    const files: MlRanking['files'] = Object.create(null);
    const ranks = new Set<number>();
    let top = 0;
    for (const item of v.files as unknown[]) {
      requireValid(object(item) && typeof item.path === 'string' && allowed.has(item.path) && !(item.path in files) &&
        Number.isSafeInteger(item.rank) && item.rank >= 1 && item.rank <= v.total && !ranks.has(item.rank) &&
        (item.priority === 'top' || item.priority === 'normal') && finite(item.score) &&
        ML_FEATURES.includes(item.top_factor) && object(item.features) && object(item.contributions) &&
        ML_FEATURES.every(name => (item.features[name] === null || (finite(item.features[name]) && item.features[name] >= 0)) &&
          finite(item.contributions[name])));
      ranks.add(item.rank);
      if (item.priority === 'top') { top += 1; }
      files[item.path] = { rank: item.rank, top: item.priority === 'top', score: item.score, top_factor: item.top_factor,
        features: Object.fromEntries(ML_FEATURES.map(n => [n, item.features[n]])) as Record<MlFeature, number | null>,
        contributions: Object.fromEntries(ML_FEATURES.map(n => [n, item.contributions[n]])) as Record<MlFeature, number> };
    }
    const unscored: string[] = [];
    for (const item of v.unscored_files as unknown[]) {
      requireValid(object(item) && typeof item.path === 'string' && allowed.has(item.path) && !(item.path in files) &&
        !unscored.includes(item.path) && typeof item.reason === 'string');
      unscored.push(item.path);
    }
    requireValid(top === v.flagged && Object.keys(files).length + unscored.length === paths.length);
    return { model: v.model, model_sha256: v.model_sha256, flagged: v.flagged, total: v.total,
      evidence: { recall_at_20pct: v.evidence.recall_at_20pct, churn_recall_at_20pct: v.evidence.churn_recall_at_20pct,
        delta_ci95: [v.evidence.delta_ci95[0], v.evidence.delta_ci95[1]], verdict: v.evidence.verdict }, files, unscored };
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

/** FR-07: rule-based Code Health (code-health-rules-v1, 1-10) and hotspots. Not a probability. */
export const HEALTH_RULES = ['COMPLEX_FUNCTION', 'LONG_FUNCTION', 'DEEP_NESTING', 'MANY_PARAMETERS', 'LARGE_FILE', 'MANY_COMPLEX_FUNCTIONS'] as const;
export type HealthRule = typeof HEALTH_RULES[number];
export type HealthFinding = { rule_id: HealthRule; penalty: number; value: number; threshold: number; function: string | null; line: number | null };
export type CodeHealth = {
  policy: string; hotspot_policy: string | null; hotspots: number;
  files: Record<string, { score: number; level: 'healthy' | 'warning' | 'alert'; hotspot: boolean | null; findings: HealthFinding[] }>;
  unavailable: Record<string, string>;
};
export async function fetchCodeHealth(options: ClientOptions, scanId: string, paths: string[]): Promise<CodeHealth | undefined> {
  const endpoint = normalizeEndpoint(options.endpoint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(options.requestTimeoutMs, 30000));  // reads every pinned blob
  try {
    if (options.githubSessionId && !/^[a-f0-9]{32}$/.test(options.githubSessionId)) { return undefined; }
    const prefix = options.githubSessionId ? `/github/${options.githubSessionId}` : '';
    const response = await fetch(`${endpoint}${prefix}/api/v1/scans/${scanId}/code-health`, {
      headers: { Authorization: `Bearer ${options.token}` }, redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) { return undefined; }
    const v: unknown = await response.json();
    requireValid(object(v) && v.scan_id === scanId && v.status === 'rule_based_not_validated' && v.policy === 'code-health-rules-v1' &&
      (v.hotspot_policy === null || v.hotspot_policy === 'churn-top20-x-health-below-8-v1') && noScoreClaim(v) &&
      Number.isSafeInteger(v.hotspots) && Array.isArray(v.files) && Array.isArray(v.unavailable_files));
    const allowed = new Set(paths);
    const files: CodeHealth['files'] = Object.create(null);
    const unavailable: Record<string, string> = Object.create(null);
    let hotspots = 0;
    for (const item of v.files as unknown[]) {
      requireValid(object(item) && typeof item.path === 'string' && allowed.has(item.path) && !(item.path in files) &&
        finite(item.score) && item.score >= 1 && item.score <= 10 && ['healthy', 'warning', 'alert'].includes(item.level) &&
        (item.hotspot === null || typeof item.hotspot === 'boolean') && (item.hotspot === null) === (v.hotspot_policy === null) &&
        Array.isArray(item.findings) && item.findings.length <= HEALTH_RULES.length);
      const findings = (item.findings as unknown[]).map(f => {
        requireValid(object(f) && HEALTH_RULES.includes(f.rule_id) && finite(f.penalty) && f.penalty > 0 && finite(f.value) &&
          finite(f.threshold) && (f.function === null || (typeof f.function === 'string' && f.function.length <= 500)) &&
          (f.line === null || (Number.isSafeInteger(f.line) && f.line >= 1)));
        return { rule_id: f.rule_id, penalty: f.penalty, value: f.value, threshold: f.threshold, function: f.function, line: f.line } as HealthFinding;
      });
      if (item.hotspot === true) { hotspots += 1; }
      files[item.path] = { score: item.score, level: item.level, hotspot: item.hotspot, findings };
    }
    for (const item of v.unavailable_files as unknown[]) {
      requireValid(object(item) && typeof item.path === 'string' && allowed.has(item.path) && !(item.path in files) &&
        !(item.path in unavailable) && typeof item.reason === 'string' && /^[A-Z_]{1,64}$/.test(item.reason));
      unavailable[item.path] = item.reason;
    }
    requireValid(hotspots === v.hotspots && Object.keys(files).length + Object.keys(unavailable).length === paths.length);
    return { policy: v.policy, hotspot_policy: v.hotspot_policy, hotspots, files, unavailable };
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

/** Security warnings (bandit-v1): Bandit static analysis of the scanned Python files. Advisory, not a ranking. */
export const SECURITY_LEVELS = ['high', 'medium', 'low'] as const;
export type SecurityLevel = typeof SECURITY_LEVELS[number];
export type SecurityItem = { path: string; line: number; end_line: number; rule_id: string; rule_name: string;
  severity: SecurityLevel; confidence: SecurityLevel; message: string; cwe: number | null; more_info: string | null; test_file: boolean };
/** Leaked secrets (secret-patterns-v1) in every file of the commit. The value is never sent, only a masked hint. */
export const SECRET_KINDS = ['PRIVATE_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'AWS_ACCESS_KEY_ID', 'GITHUB_TOKEN', 'GOOGLE_API_KEY',
  'STRIPE_SECRET_KEY', 'SLACK_TOKEN', 'SLACK_WEBHOOK', 'HUGGINGFACE_TOKEN', 'DATABASE_URL_PASSWORD', 'ENV_FILE_SECRET', 'HARDCODED_SECRET'] as const;
export type SecretItem = { path: string; line: number; kind: typeof SECRET_KINDS[number]; label: string; severity: 'high' | 'medium';
  hint: string; test_file: boolean };
export type Secrets = { files_scanned: number; total: number; truncated: boolean; summary: { high: number; medium: number };
  env_files: string[]; items: SecretItem[]; skipped: number };
export type Security = { tool_version: string | null; bandit_error: string | null; files_scanned: number; summary: Record<SecurityLevel, number>;
  total: number; truncated: boolean; items: SecurityItem[]; unavailable: Record<string, string>; secrets: Secrets };
/** A repository path from the backend: relative, '/'-separated, no '.' or '..' parts. */
const repoPath = (p: unknown): p is string => typeof p === 'string' && p.length > 0 && p.length <= 4096 && !p.startsWith('/') &&
  !p.includes('\\') && !/^[A-Za-z]:/.test(p) && p.split('/').every(part => part !== '' && part !== '.' && part !== '..');
function parseSecrets(v: unknown): Secrets {
  requireValid(object(v) && v.policy === 'secret-patterns-v1' && count(v.files_scanned) && count(v.total) && typeof v.truncated === 'boolean' &&
    object(v.summary) && count(v.summary.high) && count(v.summary.medium) && Array.isArray(v.env_files) && v.env_files.every(repoPath) &&
    Array.isArray(v.items) && v.items.length <= v.total && Array.isArray(v.skipped_files) && noScoreClaim(v));
  const items = (v.items as unknown[]).map(i => {
    requireValid(object(i) && repoPath(i.path) && Number.isSafeInteger(i.line) && i.line >= 1 && SECRET_KINDS.includes(i.kind) &&
      typeof i.label === 'string' && i.label.length <= 200 && (i.severity === 'high' || i.severity === 'medium') &&
      typeof i.hint === 'string' && i.hint.length <= 40 && typeof i.test_file === 'boolean' && !('value' in i));
    return { path: i.path, line: i.line, kind: i.kind, label: i.label, severity: i.severity, hint: i.hint, test_file: i.test_file } as SecretItem;
  });
  return { files_scanned: v.files_scanned, total: v.total, truncated: v.truncated, summary: { high: v.summary.high, medium: v.summary.medium },
    env_files: [...v.env_files], items, skipped: v.skipped_files.length };
}
export type SecurityOutcome = Security | { error: string };
export async function fetchSecurity(options: ClientOptions, scanId: string, paths: string[]): Promise<SecurityOutcome | undefined> {
  const endpoint = normalizeEndpoint(options.endpoint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(options.requestTimeoutMs, 180000));  // Bandit reads every file
  try {
    if (options.githubSessionId && !/^[a-f0-9]{32}$/.test(options.githubSessionId)) { return undefined; }
    const prefix = options.githubSessionId ? `/github/${options.githubSessionId}` : '';
    const response = await fetch(`${endpoint}${prefix}/api/v1/scans/${scanId}/security`, {
      headers: { Authorization: `Bearer ${options.token}` }, redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) {
      const body: any = await response.json().catch(() => undefined);
      const code = object(body) && object(body.error) ? body.error.code : undefined;
      if (response.status === 404 && code !== 'SCAN_NOT_FOUND') { return { error: 'The running backend has no security check. Run "GIRA: Restart Backend" to start the bundled backend.' }; }
      return { error: 'The security check could not run for this scan.' };
    }
    const v: unknown = await response.json();
    requireValid(object(v) && v.scan_id === scanId && v.status === 'advisory_not_validated' && v.policy === 'bandit-v1' &&
      noScoreClaim(v) && object(v.tool) && v.tool.name === 'bandit' && (typeof v.tool.version === 'string' || v.tool.version === null) &&
      (v.error === null || (object(v.error) && typeof v.error.code === 'string')) &&
      count(v.files_scanned) && count(v.total) && typeof v.truncated === 'boolean' && object(v.summary) &&
      SECURITY_LEVELS.every(level => count(v.summary[level])) && Array.isArray(v.items) && Array.isArray(v.unavailable_files) &&
      v.items.length <= v.total);
    const allowed = new Set(paths);
    const items = (v.items as unknown[]).map(i => {
      requireValid(object(i) && typeof i.path === 'string' && allowed.has(i.path) && Number.isSafeInteger(i.line) && i.line >= 1 &&
        Number.isSafeInteger(i.end_line) && i.end_line >= i.line && typeof i.rule_id === 'string' && /^B\d{3}$/.test(i.rule_id) &&
        typeof i.rule_name === 'string' && i.rule_name.length <= 100 && SECURITY_LEVELS.includes(i.severity) &&
        SECURITY_LEVELS.includes(i.confidence) && typeof i.message === 'string' && i.message.length <= 1000 &&
        (i.cwe === null || (Number.isSafeInteger(i.cwe) && i.cwe > 0)) && typeof i.test_file === 'boolean' &&
        (i.more_info === null || (typeof i.more_info === 'string' && i.more_info.startsWith('https://bandit.readthedocs.io/'))));
      return { path: i.path, line: i.line, end_line: i.end_line, rule_id: i.rule_id, rule_name: i.rule_name, severity: i.severity,
        confidence: i.confidence, message: i.message, cwe: i.cwe, more_info: i.more_info, test_file: i.test_file } as SecurityItem;
    });
    const unavailable: Record<string, string> = Object.create(null);
    for (const item of v.unavailable_files as unknown[]) {
      requireValid(object(item) && typeof item.path === 'string' && allowed.has(item.path) && !(item.path in unavailable) &&
        typeof item.reason === 'string' && /^[A-Z_]{1,64}$/.test(item.reason));
      unavailable[item.path] = item.reason;
    }
    const banditError = v.error === null ? null : v.error.code === 'BANDIT_NOT_INSTALLED'
      ? 'Bandit is not installed in the backend environment. Run "GIRA: Restart Backend" to update it.'
      : 'Bandit could not complete the check for this scan.';
    return { tool_version: v.tool.version, bandit_error: banditError, secrets: parseSecrets(v.secrets), files_scanned: v.files_scanned, summary: { high: v.summary.high, medium: v.summary.medium,
      low: v.summary.low }, total: v.total, truncated: v.truncated, items, unavailable };
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

const coverageKeys = ['attempted_files', 'parsed_files', 'failed_files', 'syntax_error_files', 'skipped_files', 'total_functions'] as const;
function parseAnalysis(value: unknown): FunctionAnalysis {
  requireValid(object(value) && ['not_run', 'completed', 'partial', 'failed'].includes(value.function_analysis_status) &&
    (value.reason === null || typeof value.reason === 'string') && coverageKeys.every(key => count(value[key])) &&
    value.attempted_files === value.parsed_files + value.failed_files && value.syntax_error_files <= value.failed_files);
  const state = value.function_analysis_status;
  requireValid(state !== 'not_run' || (value.attempted_files === 0 && value.total_functions === 0 && !!value.reason));
  requireValid(state !== 'failed' || (value.parsed_files === 0 && value.failed_files > 0 && value.total_functions === 0 && !!value.reason));
  requireValid(state !== 'completed' || (value.parsed_files > 0 && value.failed_files === 0 && value.skipped_files === 0));
  requireValid(state !== 'partial' || (value.parsed_files > 0 && value.failed_files + value.skipped_files > 0 && !!value.reason));
  return value as FunctionAnalysis;
}

export function parseManifest(value: unknown, id: string, repositoryId: string, hash: string): ScanResult {
  requireValid(object(value) && value.result_schema_version === 'git-report-s2-v4' && Array.isArray(value.files));
  const analysis = parseAnalysis(value.function_analysis);
  requireValid(value.files.every((file: unknown) => object(file) && !('functions' in file) &&
    ['completed', 'failed', 'skipped'].includes(file.function_analysis_status) &&
    (file.function_analysis_status === 'completed' ? count(file.function_count) : file.function_count === null)));
  requireValid(new Set(value.files.map((file: any) => file.path)).size === value.files.length);
  requireValid(value.files.length === analysis.attempted_files + analysis.skipped_files &&
    value.files.filter((file: any) => file.function_analysis_status === 'completed').length === analysis.parsed_files &&
    value.files.filter((file: any) => file.function_analysis_status === 'failed').length === analysis.failed_files &&
    value.files.reduce((sum: number, file: any) => sum + (file.function_count ?? 0), 0) === analysis.total_functions);
  // Reuse metric validation without treating functions as part of the wire manifest.
  parseSprint2Result({ ...value, result_schema_version: 'git-report-s2-v3',
    files: value.files.map((file: any) => ({ ...file, functions: [] })) }, id, repositoryId, hash);
  return value as unknown as ScanResult;
}

export function parseFunctionPage(value: unknown, id: string, hash: string, analysis: FunctionAnalysis, paths: Set<string>):
  { items: FunctionResult[]; next_cursor: string | null; warnings: ScanResult['warnings'] } {
  requireValid(object(value) && value.function_page_schema_version === 'function-page-v1' && value.scan_id === id &&
    value.full_commit_hash === hash && Array.isArray(value.items) &&
    (value.next_cursor === null || (typeof value.next_cursor === 'string' && value.next_cursor.length > 0 && value.next_cursor.length <= 1024)));
  const summary = parseAnalysis(value);
  requireValid([...coverageKeys, 'reason', 'function_analysis_status'].every(key => value[key] === (analysis as any)[key]));
  requireValid(value.items.length <= summary.total_functions);
  warnings(value.warnings);
  for (const fn of value.items) {
    requireValid(object(fn) && paths.has(fn.file_path) && typeof fn.qualified_name === 'string' && fn.qualified_name.length > 0 &&
      count(fn.definition_index) && fn.definition_index >= 1 && count(fn.start_line) && fn.start_line >= 1 &&
      count(fn.end_line) && fn.end_line >= fn.start_line && typeof fn.function_policy_version === 'string' && fn.function_policy_version.length > 0 &&
      (fn.raw_complexity === null || (count(fn.raw_complexity) && fn.raw_complexity >= 1)) &&
      (fn.priority_percentile === null || (typeof fn.priority_percentile === 'number' && Number.isFinite(fn.priority_percentile) && fn.priority_percentile >= 0 && fn.priority_percentile <= 1)) &&
      ['eligible', 'ineligible'].includes(fn.eligibility) && (fn.reason === null || typeof fn.reason === 'string') && Array.isArray(fn.evidence));
    requireValid(fn.eligibility === 'eligible' ? fn.raw_complexity !== null && fn.evidence.length > 0 : !!fn.reason && fn.priority_percentile === null);
    for (const fact of fn.evidence) {
      requireValid(object(fact) && fact.name === 'raw_complexity' && count(fact.value) && fact.value === fn.raw_complexity &&
        fact.unit === 'decision_count_plus_one' && fact.definition_version === fn.function_policy_version &&
        fact.source_kind === 'static_analysis' && fact.source_revision === hash && fact.window === null);
    }
  }
  return value as any;
}
