/**
 * User-confirmed bug-fix labels (tab 6) and the v5 defect probability (passed holdout v5, H1-H4).
 * FR-07: risk_score is the same v5 probability, filled by the backend only after the real-user pilot passed
 * (--risk-score-enablement); otherwise every file carries risk_score null with a reason.
 * Only the extension host talks to the backend; the GitHub token is sent once per label write
 * so the backend can verify push permission, and is never given to the webview.
 */
import { normalizeEndpoint } from './client';

export type LabelAccess = { endpoint: string; token: string; scanId: string; hash: string; paths: Set<string> };
export type CommitLabel = 'bugfix' | 'not_bugfix';
export type Candidate = {
  commit: string; subject: string; committed_at: number; reason: 'keyword' | 'random_sample';
  product_files_touched: number; files_preview: string[]; label: CommitLabel | null; labeled_by: string | null;
};
export type Candidates = {
  github_repository: string | null; lookback_days: number; required: number; labeled: number; complete: boolean;
  commits: Candidate[];
};
export type RiskScorePolicy =
  | { enabled: true; policy: string; model: string; params_sha256: string; enablement_sha256: string; pilot_repos: number }
  | { enabled: false; policy: string; reason: string };
export type Probability = {
  status: 'validated_holdout_v5'; reproduction_h5: string; horizon_days: number; labels_used: number; product_files: number; excluded_files: number;
  repository_rate: { estimate: number; interval90: [number, number]; past_quarter_rates: number[]; missed_fix_rate: number };
  official_risk_score_enabled: boolean; risk_score: RiskScorePolicy;
  files: Array<{ path: string; churn: number | null; probability: number; interval90: [number, number]; risk_score: number | null }>;
  unscored_files: string[];
};
export type Failure = { code: string; message: string; details?: Record<string, unknown> };
export type Outcome<T> = { ok: true; value: T } | { ok: false; error: Failure };

const SHA = /^[0-9a-f]{40}$/;
const object = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const unit = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
const interval = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && unit(value[0]) && unit(value[1]) && value[0] <= value[1];
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const HEX64 = /^[0-9a-f]{64}$/;

function riskPolicy(official: unknown, value: unknown): RiskScorePolicy | undefined {
  if (!object(value) || typeof value.policy !== 'string' || value.enabled !== official) { return undefined; }
  if (official === true) {
    return typeof value.model === 'string' && typeof value.params_sha256 === 'string' && HEX64.test(value.params_sha256) &&
      typeof value.enablement_sha256 === 'string' && HEX64.test(value.enablement_sha256) && count(value.pilot_repos) && value.pilot_repos >= 3
      ? { enabled: true, policy: value.policy, model: value.model, params_sha256: value.params_sha256,
          enablement_sha256: value.enablement_sha256, pilot_repos: value.pilot_repos } : undefined;
  }
  return official === false && typeof value.reason === 'string' ? { enabled: false, policy: value.policy, reason: value.reason } : undefined;
}

const MESSAGES = (): Record<string, string> => ({
  GITHUB_TOKEN_REQUIRED: 'Sign in to GitHub to label commits.',
  GITHUB_TOKEN_INVALID: 'GitHub rejected the token. Sign in to GitHub again in VS Code.',
  REPO_PERMISSION_DENIED: 'This GitHub account has no push permission on the repository, so it cannot label commits.',
  REPO_NOT_PUBLIC: 'Research labeling (pilot amendment A1) only works on public GitHub repositories.',
  REPO_REMOTE_UNSUPPORTED: 'The repository has no origin remote on github.com, so permission cannot be verified.',
  GITHUB_UNAVAILABLE: 'Could not check GitHub permission. Try again later.',
  LABELS_INSUFFICIENT: 'Label every commit in the list before computing the probability.',
  PROBABILITY_DISABLED: 'The backend has probability turned off (--defect-probability off).',
  HISTORY_INCOMPLETE: 'Git history is incomplete (shallow clone).',
  TOO_FEW_FILES: 'At least 3 product files are needed.',
  RESCAN_REQUIRED: 'Scan again with the current backend.',
  INVALID_RESPONSE: 'The backend returned invalid data.',
  CONNECTION_FAILED: 'Cannot connect to the backend.',
});

export function labelMessage(code: string): string { return MESSAGES()[code] ?? `Error ${code}.`; }

async function call(access: LabelAccess, route: string, init: RequestInit = {}, timeoutMs = 15000): Promise<Outcome<unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = normalizeEndpoint(access.endpoint.replace(/\/github\/[a-f0-9]{32}$/, ''));
    const prefix = access.endpoint.slice(endpoint.length);
    const response = await fetch(`${endpoint}${prefix}${route}`, {
      ...init, redirect: 'error', signal: controller.signal,
      headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${access.token}` },
    });
    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const error = object(payload) && object(payload.error) && typeof payload.error.code === 'string' ? payload.error : undefined;
      const code = error?.code ?? 'CONNECTION_FAILED';
      return { ok: false, error: { code, message: labelMessage(code), details: object(error?.details) ? error!.details : undefined } };
    }
    return { ok: true, value: payload };
  } catch {
    return { ok: false, error: { code: 'CONNECTION_FAILED', message: labelMessage('CONNECTION_FAILED') } };
  } finally { clearTimeout(timer); }
}

function invalid<T>(): Outcome<T> { return { ok: false, error: { code: 'INVALID_RESPONSE', message: labelMessage('INVALID_RESPONSE') } }; }

export async function fetchCandidates(access: LabelAccess): Promise<Outcome<Candidates>> {
  const result = await call(access, `/api/v1/scans/${access.scanId}/bugfix-candidates`);
  if (!result.ok) { return result; }
  const v = result.value;
  if (!object(v) || v.scan_id !== access.scanId || v.full_commit_hash !== access.hash || !Array.isArray(v.commits) ||
      !count(v.required) || !count(v.labeled) || typeof v.complete !== 'boolean' || !count(v.lookback_days) ||
      !(v.github_repository === null || typeof v.github_repository === 'string')) { return invalid(); }
  const seen = new Set<string>();
  for (const c of v.commits as unknown[]) {
    if (!object(c) || typeof c.commit !== 'string' || !SHA.test(c.commit) || seen.has(c.commit) ||
        typeof c.subject !== 'string' || !count(c.committed_at) || !['keyword', 'random_sample'].includes(c.reason) ||
        !count(c.product_files_touched) || !Array.isArray(c.files_preview) || !c.files_preview.every((p: unknown) => typeof p === 'string') ||
        !(c.label === null || c.label === 'bugfix' || c.label === 'not_bugfix') ||
        !(c.labeled_by === null || typeof c.labeled_by === 'string')) { return invalid(); }
    seen.add(c.commit);
  }
  const labeled = (v.commits as Candidate[]).filter(c => c.label !== null).length;
  if (v.required !== v.commits.length || v.labeled !== labeled || v.complete !== (labeled === v.required)) { return invalid(); }
  return { ok: true, value: { github_repository: v.github_repository, lookback_days: v.lookback_days, required: v.required,
    labeled: v.labeled, complete: v.complete, commits: v.commits } };
}

export async function putLabel(access: LabelAccess, commit: string, label: CommitLabel | null, githubToken: string):
  Promise<Outcome<{ commit: string; label: CommitLabel | null; labeled_by: string }>> {
  if (!SHA.test(commit) || !(label === null || label === 'bugfix' || label === 'not_bugfix')) { return invalid(); }
  const result = await call(access, `/api/v1/repository/bugfix-labels/${commit}`, {
    method: 'PUT', body: JSON.stringify({ label }),
    headers: { 'Content-Type': 'application/json', 'X-GitHub-Token': githubToken },
  });
  if (!result.ok) { return result; }
  const v = result.value;
  if (!object(v) || v.commit !== commit || v.label !== label || typeof v.labeled_by !== 'string') { return invalid(); }
  return { ok: true, value: { commit, label, labeled_by: v.labeled_by } };
}

export async function fetchProbability(access: LabelAccess): Promise<Outcome<Probability>> {
  const result = await call(access, `/api/v1/scans/${access.scanId}/defect-probability`, {}, 30000);
  if (!result.ok) { return result; }
  const v = result.value;
  if (!object(v) || v.scan_id !== access.scanId || v.full_commit_hash !== access.hash || v.status !== 'validated_holdout_v5' || !object(v.validation) || v.validation.holdout !== 'v5' ||
      typeof v.validation.reproduction_h5 !== 'string' ||
      typeof v.official_risk_score_enabled !== 'boolean' || !Array.isArray(v.files) || !Array.isArray(v.unscored_files) || !object(v.repository_rate) ||
      !unit(v.repository_rate.estimate) || !interval(v.repository_rate.interval90) || !unit(v.repository_rate.missed_fix_rate) ||
      !Array.isArray(v.repository_rate.past_quarter_rates) || !v.repository_rate.past_quarter_rates.every(unit) ||
      !count(v.labels_used) || !count(v.product_files) || !count(v.excluded_files) || !count(v.horizon_days)) { return invalid(); }
  const official: boolean = v.official_risk_score_enabled;
  const policy = riskPolicy(official, v.risk_score);
  if (!policy) { return invalid(); }
  const seen = new Set<string>();
  for (const f of v.files as unknown[]) {
    if (!object(f) || typeof f.path !== 'string' || !access.paths.has(f.path) || seen.has(f.path) || !unit(f.probability) ||
        !interval(f.interval90) || f.probability < f.interval90[0] - 1e-9 || f.probability > f.interval90[1] + 1e-9 ||
        !(f.churn === null || count(f.churn))) { return invalid(); }
    // risk_score is either exactly the validated probability (pilot passed) or null with the backend's reason.
    if (official ? f.risk_score !== f.probability || f.risk_score_reason !== null
        : f.risk_score !== null || typeof f.risk_score_reason !== 'string') { return invalid(); }
    seen.add(f.path);
  }
  for (const u of v.unscored_files as unknown[]) {
    if (!object(u) || typeof u.path !== 'string' || !access.paths.has(u.path) || seen.has(u.path) || u.risk_score !== null ||
        typeof u.risk_score_reason !== 'string') { return invalid(); }
    seen.add(u.path);
  }
  if (v.files.length !== v.product_files || v.unscored_files.length !== v.excluded_files) { return invalid(); }
  return { ok: true, value: { status: v.status, reproduction_h5: v.validation.reproduction_h5, horizon_days: v.horizon_days, labels_used: v.labels_used,
    product_files: v.product_files, excluded_files: v.excluded_files, repository_rate: v.repository_rate as Probability['repository_rate'],
    official_risk_score_enabled: official, risk_score: policy,
    files: v.files.map((f: any) => ({ path: f.path, churn: f.churn, probability: f.probability, interval90: f.interval90, risk_score: f.risk_score })),
    unscored_files: v.unscored_files.map((u: any) => u.path) } };
}
