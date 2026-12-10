/**
 * AI fix suggestions (ai-fix-suggestions-v1). Pure helpers without `vscode`, so they can be unit tested.
 *
 * The backend sends one scanned function, its GIRA scores and a fixed prompt to DeepSeek (`deepseek-flash`) and
 * returns a few short refactoring suggestions. The suggestions are advisory text from an external model; they never
 * change a GIRA score.
 */

export const AI_POLICY = 'ai-fix-suggestions-v1';
export const HIGH_FUNCTION_PERCENTILE = 0.9;
export const AI_KEY_SECRET = 'ai:deepseekApiKey';

export interface AiFunction {
  file_path: string; qualified_name: string; start_line: number; end_line: number;
  raw_complexity: number | null; priority_percentile: number | null;
}

export interface AiAssessment {
  raw_complexity: number | null; priority_percentile: number | null; complexity_threshold: number;
  length_lines: number; file_code_health: number | null; file_code_health_level: string | null;
  file_churn_top20: boolean | null; reasons: string[];
}

/** One suggestion split by the backend: `- **title** (lines a-b): detail (behaviour risk)`. */
export interface AiSuggestionItem { title: string | null; lines: [number, number] | null; detail: string; behaviour_risk: boolean }

export interface AiSuggestionResult {
  path: string; qualified_name: string; start_line: number; end_line: number; model: string;
  full_commit_hash: string; suggestions: string[]; assessment: AiAssessment;
  /** Structured form of `suggestions`; older backends do not send it. */
  items?: AiSuggestionItem[];
  source_truncated: boolean; answer_truncated: boolean;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  /** own_key: the user's DeepSeek key; gira_proxy: the team's GIRA AI service. Older backends do not send it. */
  via?: 'own_key' | 'gira_proxy';
  /** Free suggestions left today on the GIRA AI service. */
  quota?: { limit?: number; remaining?: number; reset_at?: string } | null;
}

export interface AiAccess { endpoint: string; token: string; scanId: string }

export class AiSuggestionError extends Error {
  constructor(readonly code: string, message: string) { super(message); this.name = 'AiSuggestionError'; }
}

/** Why GIRA rates this function poorly, from the scan alone; empty when it does not. */
export function lowScoringReasons(fn: AiFunction, threshold: number): string[] {
  const reasons: string[] = [];
  if (fn.raw_complexity != null && fn.raw_complexity >= threshold) { reasons.push(`complexity ${fn.raw_complexity} ≥ ${threshold}`); }
  if (fn.priority_percentile != null && fn.priority_percentile >= HIGH_FUNCTION_PERCENTILE) { reasons.push('top 10% most complex in the scan'); }
  return reasons;
}

/** Low-scoring functions of the scan, most complex first. */
export function lowScoringFunctions(functions: AiFunction[], threshold: number): AiFunction[] {
  return functions.filter(fn => lowScoringReasons(fn, threshold).length > 0)
    .sort((a, b) => (b.raw_complexity ?? 0) - (a.raw_complexity ?? 0) || a.file_path.localeCompare(b.file_path) || a.start_line - b.start_line);
}

const MESSAGES: Record<string, string> = {
  AI_KEY_MISSING: "No DeepSeek API key. Run 'GIRA: Set DeepSeek API Key' and try again.",
  AI_KEY_MISSING_NO_PROXY: "No DeepSeek API key and the free GIRA AI service is not set (gira.ai.proxyUrl). Run 'GIRA: Set DeepSeek API Key' and try again.",
  AI_TIMEOUT: 'DeepSeek did not answer in time. Try again.',
  CONNECTION_FAILED: 'Could not reach the GIRA backend. Restart it with "GIRA: Restart Backend".',
  TIMEOUT: 'The GIRA backend did not answer in time. Try again.',
  TOKEN_INVALID: 'The GIRA backend rejected the session token. Restart the backend or set the session token again.',
  ROUTE_MISSING: 'This backend has no AI suggestions route. Restart the backend so it runs the current version.',
  RESCAN_REQUIRED: 'Run a new scan, then ask for suggestions again.',
  FUNCTION_NOT_IN_SCAN: 'This function is not in the last scan. Scan again and retry.',
  SCAN_NOT_FOUND: 'The scan is no longer available on the backend. Scan again and retry.',
  INVALID_RESPONSE: 'The GIRA backend returned a response the extension could not read.',
};

/** User-facing text for an error code; the backend's own message is used for codes it explains itself. */
export function aiErrorMessage(code: string, serverMessage?: string): string {
  if (code === 'AI_KEY_MISSING' || code === 'CONNECTION_FAILED' || code === 'TIMEOUT' || code === 'ROUTE_MISSING') { return MESSAGES[code]; }
  if (serverMessage && serverMessage.trim()) { return serverMessage.trim().slice(0, 600); }
  return MESSAGES[code] ?? `AI suggestions failed (${code}).`;
}

function validResult(value: unknown, fn: AiFunction): value is AiSuggestionResult {
  const r = value as Partial<AiSuggestionResult> | null;
  return !!r && typeof r === 'object' && r.path === fn.file_path && r.qualified_name === fn.qualified_name &&
    r.start_line === fn.start_line && Number.isSafeInteger(r.end_line) && typeof r.model === 'string' &&
    typeof r.full_commit_hash === 'string' && Array.isArray(r.suggestions) && r.suggestions.length > 0 && r.suggestions.length <= 10 &&
    r.suggestions.every(s => typeof s === 'string' && s.length <= 2000) && !!r.assessment && typeof r.assessment === 'object' &&
    Array.isArray(r.assessment.reasons) && (r.items === undefined || (Array.isArray(r.items) && r.items.every(i => validItem(i, r))));
}

function validItem(i: unknown, r: Partial<AiSuggestionResult>): boolean {
  const item = i as Partial<AiSuggestionItem> | null;
  return !!item && typeof item === 'object' && typeof item.detail === 'string' && item.detail.length <= 2000 &&
    (item.title === null || (typeof item.title === 'string' && item.title.length <= 300)) && typeof item.behaviour_risk === 'boolean' &&
    (item.lines === null || (Array.isArray(item.lines) && item.lines.length === 2 && item.lines.every(Number.isSafeInteger) &&
      item.lines[0] >= (r.start_line ?? 1) && item.lines[0] <= item.lines[1] && item.lines[1] <= (r.end_line ?? 0)));
}

/** A usable https URL for the GIRA AI service, or undefined. */
export function proxyUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) { return undefined; }
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString().replace(/\/+$/, '') : undefined;
  } catch { return undefined; }
}

/**
 * POST /api/v1/scans/{id}/ai-suggestions. The API key (from SecretStorage) goes to the local backend only, in a header;
 * without it the backend falls back to its DEEPSEEK_API_KEY environment variable, then to the GIRA AI service
 * (`proxyUrl`, identified by the random `installId`), which holds the team's key and limits free use per day.
 */
export async function requestAiSuggestions(access: AiAccess, fn: AiFunction, options: {
  apiKey?: string; proxyUrl?: string; installId?: string;
  complexityThreshold: number; timeoutMs: number; signal?: AbortSignal; fetchImpl?: typeof fetch;
}): Promise<AiSuggestionResult> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  const relay = () => controller.abort();
  options.signal?.addEventListener('abort', relay);
  const headers: Record<string, string> = { Authorization: `Bearer ${access.token}`, 'Content-Type': 'application/json' };
  if (options.apiKey) { headers['X-GIRA-AI-Key'] = options.apiKey; }
  else if (options.proxyUrl && options.installId) { headers['X-GIRA-AI-Proxy'] = options.proxyUrl; headers['X-GIRA-Install-Id'] = options.installId; }
  let response: Response;
  try {
    response = await doFetch(`${access.endpoint}/api/v1/scans/${encodeURIComponent(access.scanId)}/ai-suggestions`, {
      method: 'POST', headers, redirect: 'error', signal: controller.signal,
      body: JSON.stringify({ path: fn.file_path, qualified_name: fn.qualified_name, start_line: fn.start_line,
        complexity_threshold: options.complexityThreshold }),
    });
  } catch {
    if (options.signal?.aborted) { throw new AiSuggestionError('CANCELLED', 'Cancelled.'); }
    const code = controller.signal.aborted ? 'TIMEOUT' : 'CONNECTION_FAILED';
    throw new AiSuggestionError(code, aiErrorMessage(code));
  } finally { clearTimeout(timer); options.signal?.removeEventListener('abort', relay); }
  const payload = await response.json().catch(() => undefined) as Record<string, unknown> | undefined;
  if (!response.ok) {
    const error = (payload?.error ?? {}) as { code?: unknown; message?: unknown };
    let code = typeof error.code === 'string' ? error.code : `HTTP_${response.status}`;
    if (code === 'HTTP_ERROR' && (response.status === 404 || response.status === 405)) { code = 'ROUTE_MISSING'; }
    throw new AiSuggestionError(code, aiErrorMessage(code, typeof error.message === 'string' ? error.message : undefined));
  }
  if (!validResult(payload, fn)) { throw new AiSuggestionError('INVALID_RESPONSE', aiErrorMessage('INVALID_RESPONSE')); }
  return payload;
}

function escape(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

/** Inline `code` spans only; everything else is escaped text. */
function inline(text: string): string {
  return escape(text).replace(/`([^`]+)`/g, '<code>$1</code>');
}

type Tone = 'bad' | 'warn' | 'ok' | 'none';

/** The score tiles at the top of the panel. Pure, so the wording and colours can be tested. */
export function scoreTiles(a: AiAssessment): Array<{ label: string; value: string; note: string; tone: Tone }> {
  const p = a.priority_percentile;
  const health = a.file_code_health_level;
  return [
    { label: 'Complexity', value: a.raw_complexity == null ? '—' : String(a.raw_complexity), note: `threshold ${a.complexity_threshold}`,
      tone: a.raw_complexity == null ? 'none' : a.raw_complexity >= a.complexity_threshold ? 'bad' : 'ok' },
    { label: 'Complexity rank', value: p == null ? '—' : `Top ${Math.max(1, Math.round((1 - p) * 100))}%`, note: 'of functions in the scan',
      tone: p == null ? 'none' : p >= HIGH_FUNCTION_PERCENTILE ? 'warn' : 'ok' },
    { label: 'Length', value: `${a.length_lines}`, note: 'lines', tone: a.length_lines >= 51 ? 'warn' : 'ok' },
    { label: 'File Code Health', value: a.file_code_health == null ? '—' : `${a.file_code_health}/10`, note: health ?? 'not measured',
      tone: health === 'alert' ? 'bad' : health === 'warning' ? 'warn' : health === 'healthy' ? 'ok' : 'none' },
    { label: 'File churn', value: a.file_churn_top20 == null ? '—' : a.file_churn_top20 ? 'Top 20%' : 'Normal', note: 'changes in Git history',
      tone: a.file_churn_top20 == null ? 'none' : a.file_churn_top20 ? 'warn' : 'ok' },
  ];
}

/** Items to show: the backend's structured items, or the plain suggestions of an older backend. */
export function displayItems(result: AiSuggestionResult): AiSuggestionItem[] {
  return result.items?.length ? result.items : result.suggestions.map(detail => ({ title: null, lines: null, detail, behaviour_risk: false }));
}

function openLink(path: string, line: number, label: string): string {
  const args = encodeURIComponent(JSON.stringify([path, line]));
  return `<a class="lines" href="command:gira.openReviewedSource?${args}" title="Open the scanned code at line ${line}">${escape(label)}</a>`;
}

/** Static HTML for the suggestions panel (no scripts; links only run gira.openReviewedSource). */
export function renderAiSuggestions(result: AiSuggestionResult, cspSource = ''): string {
  const a = result.assessment;
  const tiles = scoreTiles(a).map(t => `<div class="tile ${t.tone}"><div class="label">${escape(t.label)}</div>
<div class="value">${escape(t.value)}</div><div class="note">${escape(t.note)}</div></div>`).join('');
  const cards = displayItems(result).map((item, index) => `<li class="card">
<div class="num">${index + 1}</div><div class="body">
<div class="head">${item.title ? `<span class="title">${inline(item.title)}</span>` : ''}${item.lines
    ? openLink(result.path, item.lines[0], item.lines[0] === item.lines[1] ? `Line ${item.lines[0]}` : `Lines ${item.lines[0]}–${item.lines[1]}`) : ''}${item.behaviour_risk
    ? '<span class="risk" title="The model says this change could alter behaviour">May change behaviour</span>' : ''}</div>
<p>${inline(item.detail)}</p></div></li>`).join('');
  const tokens = result.usage?.total_tokens;
  const name = result.qualified_name;
  const viaProxy = result.via === 'gira_proxy';
  const left = viaProxy && Number.isSafeInteger(result.quota?.remaining) && Number.isSafeInteger(result.quota?.limit)
    ? ` · ${result.quota!.remaining} of ${result.quota!.limit} free suggestions left today` : '';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' ${cspSource};">
<title>GIRA AI suggestions</title>
<style>
:root{--radius:8px;--gap:12px;--bad:var(--vscode-editorError-foreground,#f14c4c);--warn:var(--vscode-editorWarning-foreground,#cca700);
--ok:var(--vscode-testing-iconPassed,#73c991);--line:var(--vscode-panel-border,rgba(128,128,128,.35));
--card:var(--vscode-editorWidget-background,rgba(128,128,128,.08));--muted:var(--vscode-descriptionForeground,#999)}
*{box-sizing:border-box}body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size,13px);color:var(--vscode-foreground);
margin:0;padding:20px 24px 28px;line-height:1.55;max-width:980px}
code{font-family:var(--vscode-editor-font-family);font-size:.95em;background:var(--vscode-textCodeBlock-background,rgba(128,128,128,.15));padding:1px 5px;border-radius:4px}
a{color:var(--vscode-textLink-foreground);text-decoration:none}a:hover{text-decoration:underline}
.eyebrow{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:600}
h1{font-family:var(--vscode-editor-font-family);font-size:1.45em;font-weight:600;margin:4px 0 6px;word-break:break-all}
.meta{display:flex;flex-wrap:wrap;gap:6px 14px;color:var(--muted);font-size:.92em;align-items:center}
.pill{border:1px solid var(--line);border-radius:999px;padding:1px 9px;font-size:.88em}
h2{font-size:.82em;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);margin:26px 0 10px;font-weight:600}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:var(--gap);margin-top:18px}
.tile{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--line);border-radius:var(--radius);padding:10px 12px}
.tile.bad{border-left-color:var(--bad)}.tile.warn{border-left-color:var(--warn)}.tile.ok{border-left-color:var(--ok)}
.tile .label{font-size:.8em;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
.tile .value{font-size:1.5em;font-weight:600;margin:2px 0}.tile.bad .value{color:var(--bad)}.tile.warn .value{color:var(--warn)}
.tile .note{font-size:.85em;color:var(--muted)}
.reasons{margin:0;padding:0;list-style:none}.reasons li{padding:3px 0 3px 18px;position:relative}
.reasons li::before{content:"";position:absolute;left:4px;top:.72em;width:6px;height:6px;border-radius:50%;background:var(--warn)}
.cards{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--gap)}
.card{display:flex;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:12px 14px}
.num{flex:0 0 26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:.9em;
background:var(--vscode-button-background,#0e639c);color:var(--vscode-button-foreground,#fff)}
.body{flex:1;min-width:0}.body p{margin:4px 0 0}
.head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}.title{font-weight:600;font-size:1.04em}
.lines{font-family:var(--vscode-editor-font-family);font-size:.85em;border:1px solid var(--line);border-radius:4px;padding:0 6px}
.risk{font-size:.8em;font-weight:600;color:var(--warn);border:1px solid var(--warn);border-radius:999px;padding:0 8px}
.notice{margin-top:14px;font-size:.9em;color:var(--muted)}
footer{margin-top:28px;padding-top:12px;border-top:1px solid var(--line);font-size:.86em;color:var(--muted)}
</style></head><body>
<div class="eyebrow">GIRA · AI fix suggestions</div>
<h1>${escape(name)}</h1>
<div class="meta">${openLink(result.path, result.start_line, `${result.path}:${result.start_line}–${result.end_line}`)}
<span>commit <code>${escape(result.full_commit_hash.slice(0, 12))}</code></span><span class="pill">${escape(result.model)}</span></div>
<div class="tiles">${tiles}</div>
${a.reasons.length ? `<h2>Why GIRA flagged it</h2><ul class="reasons">${a.reasons.map(r => `<li>${escape(r.charAt(0).toUpperCase() + r.slice(1))}</li>`).join('')}</ul>` : ''}
<h2>Suggestions</h2>
<ol class="cards">${cards}</ol>
${result.answer_truncated ? '<p class="notice">The answer was cut at the length limit.</p>' : ''}
${result.source_truncated ? '<p class="notice">The function is long; only its first part was sent.</p>' : ''}
<footer>Generated by ${escape(result.model)} (DeepSeek${viaProxy ? ', through the free GIRA AI service' : ''}) from this function's source and its GIRA scores${tokens ? ` · ${tokens.toLocaleString('en-US')} tokens` : ''}${escape(left)}.
These are suggestions to review, not verified fixes. GIRA scores are review hints, not proof of a defect; run your tests after any change.</footer>
</body></html>`;
}
