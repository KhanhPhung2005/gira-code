/**
 * GIRA AI proxy (ai-fix-suggestions-v1): a Cloudflare Worker that holds the team's DeepSeek API key so GIRA users
 * can ask for AI fix suggestions without a key of their own.
 *
 * - The client sends only the user message (the function's GIRA measurements and its numbered source). The worker
 *   adds the fixed system prompt, forces the model and the answer length, so it cannot be used as a general chatbot.
 * - Limits per UTC day: PER_INSTALL_DAILY per GIRA install, PER_IP_DAILY per client IP and GLOBAL_DAILY in total.
 *   Only successful answers are counted. Counters live in the QUOTA KV namespace.
 * - Request bodies and source code are never logged or stored.
 *
 * The system prompt must stay identical to SYSTEM_PROMPT in backend/ai_suggestions.py (a backend test checks it).
 */

export const POLICY = 'ai-fix-suggestions-v1';
export const SYSTEM_PROMPT =
  "You are a senior Python reviewer. You receive one Python function and the static measurements a code-review " +
  "tool (GIRA) reported for it. Give short, concrete refactoring suggestions that address those measurements: " +
  "lower cyclomatic complexity, shorten the function, reduce nesting, make the code easier to test.\n" +
  "Rules:\n" +
  "- Answer with 3 to 5 bullet points, most valuable first. Write every bullet in exactly this form:\n" +
  "  - **<short imperative title, at most 8 words>** (lines <first>-<last>): <one or two sentences>\n" +
  "  Use the line numbers shown on the left of the source. Leave out the \"(lines ...)\" part only when the " +
  "suggestion is about the whole function.\n" +
  "- Name the exact branches or variables you mean; suggest a concrete technique (extract function, " +
  "guard clause, lookup table, early return, split responsibilities, and so on).\n" +
  "- Keep the behaviour the same. If a change could alter behaviour, explain how and end the bullet with " +
  "\"(behaviour risk)\".\n" +
  "- Do not rewrite the whole function and do not add any text before or after the bullets.\n" +
  "- The measurements are review hints, not proof of a bug; do not claim the function has a defect unless the " +
  "code clearly shows one.";

const DEFAULTS = { PER_INSTALL_DAILY: 20, PER_IP_DAILY: 100, GLOBAL_DAILY: 1000, MODEL: 'deepseek-flash',
  DEEPSEEK_BASE_URL: 'https://api.deepseek.com', UPSTREAM_TIMEOUT_MS: 40000 };
export const MAX_USER_CHARS = 32000;
export const MAX_OUTPUT_TOKENS = 700;
const MAX_BODY_BYTES = 128 * 1024;
const INSTALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY_SECONDS = 86400;

function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });
}

function fail(status, code, message, extra = {}) {
  return json(status, { error: { code, message, retryable: status === 429 || status >= 500 } }, extra);
}

function limit(env, name) {
  const value = Number(env[name] ?? DEFAULTS[name]);
  return Number.isInteger(value) && value >= 0 ? value : DEFAULTS[name];
}

/** UTC day key and the seconds left until the next UTC midnight. */
export function day(now = Date.now()) {
  const d = new Date(now);
  const key = d.toISOString().slice(0, 10);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return { key, resetSeconds: Math.max(1, Math.ceil((next - now) / 1000)), resetAt: new Date(next).toISOString() };
}

async function count(kv, key) {
  const value = Number(await kv.get(key));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

async function bump(kv, key, value) {
  await kv.put(key, String(value + 1), { expirationTtl: 2 * DAY_SECONDS });
}

async function upstream(env, user) {
  const base = String(env.DEEPSEEK_BASE_URL || DEFAULTS.DEEPSEEK_BASE_URL).replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limit(env, 'UPSTREAM_TIMEOUT_MS'));
  try {
    return await fetch(`${base}/chat/completions`, {
      method: 'POST', signal: controller.signal,
      headers: { Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ model: env.MODEL || DEFAULTS.MODEL, max_tokens: MAX_OUTPUT_TOKENS, temperature: 0.2, stream: false,
        thinking: { type: 'disabled' }, messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: user }] }),
    });
  } finally { clearTimeout(timer); }
}

export async function handle(request, env, now = Date.now()) {
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/health') {
    return json(200, { ok: true, policy: POLICY, per_install_daily: limit(env, 'PER_INSTALL_DAILY') });
  }
  if (url.pathname !== '/v1/suggestions') { return fail(404, 'NOT_FOUND', 'Unknown route.'); }
  if (request.method !== 'POST') { return fail(405, 'METHOD_NOT_ALLOWED', 'Use POST.'); }
  if (!env.DEEPSEEK_API_KEY || !env.QUOTA) {
    return fail(503, 'AI_PROXY_UNAVAILABLE', 'The GIRA AI service is not configured. Try again later or use your own DeepSeek API key.');
  }
  const install = (request.headers.get('X-GIRA-Install-Id') || '').toLowerCase();
  if (!INSTALL_ID.test(install)) { return fail(400, 'AI_PROXY_BAD_REQUEST', 'Missing or invalid GIRA install id.'); }
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) { return fail(413, 'AI_PROXY_BAD_REQUEST', 'The request is too large.'); }
  let body;
  try { body = JSON.parse(raw); } catch { return fail(400, 'AI_PROXY_BAD_REQUEST', 'The request is not valid JSON.'); }
  if (!body || body.policy !== POLICY || typeof body.user !== 'string' || !body.user.trim() || body.user.length > MAX_USER_CHARS) {
    return fail(400, 'AI_PROXY_BAD_REQUEST', 'The request does not follow ai-fix-suggestions-v1.');
  }

  const { key, resetSeconds, resetAt } = day(now);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const keys = { install: `i:${key}:${install}`, ip: `a:${key}:${ip}`, all: `g:${key}` };
  const perInstall = limit(env, 'PER_INSTALL_DAILY');
  const [usedInstall, usedIp, usedAll] = await Promise.all([count(env.QUOTA, keys.install), count(env.QUOTA, keys.ip), count(env.QUOTA, keys.all)]);
  const retry = { 'Retry-After': String(resetSeconds) };
  if (usedInstall >= perInstall) {
    return fail(429, 'AI_QUOTA_EXCEEDED', `You have used all ${perInstall} free AI suggestions for today. They reset at ${resetAt} (UTC). ` +
      "To continue now, save your own key with 'GIRA: Set DeepSeek API Key'.", retry);
  }
  if (usedIp >= limit(env, 'PER_IP_DAILY') || usedAll >= limit(env, 'GLOBAL_DAILY')) {
    return fail(429, 'AI_SERVICE_BUSY', `The free GIRA AI service has reached today's limit. It resets at ${resetAt} (UTC). ` +
      "To continue now, save your own key with 'GIRA: Set DeepSeek API Key'.", retry);
  }

  let response;
  try { response = await upstream(env, body.user); }
  catch (error) {
    return error && error.name === 'AbortError'
      ? fail(504, 'AI_TIMEOUT', 'DeepSeek did not answer in time. Try again.')
      : fail(502, 'AI_UPSTREAM_UNAVAILABLE', 'The GIRA AI service could not reach DeepSeek. Try again later.');
  }
  if (!response.ok) {
    if (response.status === 429) { return fail(429, 'AI_RATE_LIMITED', 'DeepSeek is busy (rate limit). Wait a moment and try again.'); }
    if (response.status === 401 || response.status === 402) {
      // The team's key or balance: not something the user can fix.
      return fail(503, 'AI_PROXY_UNAVAILABLE', 'The free GIRA AI service is unavailable right now. Use your own key with ' +
        "'GIRA: Set DeepSeek API Key' or try again later.");
    }
    return fail(502, 'AI_UPSTREAM_UNAVAILABLE', `DeepSeek returned HTTP ${response.status}. Try again later.`);
  }
  let data;
  try { data = await response.json(); } catch { return fail(502, 'AI_INVALID_RESPONSE', 'DeepSeek returned a response the GIRA AI service could not read.'); }
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) { return fail(502, 'AI_EMPTY_RESPONSE', 'DeepSeek returned no suggestions. Try again.'); }

  await Promise.all([bump(env.QUOTA, keys.install, usedInstall), bump(env.QUOTA, keys.ip, usedIp), bump(env.QUOTA, keys.all, usedAll)]);
  const usage = data.usage && typeof data.usage === 'object' ? data.usage : {};
  return json(200, {
    model: typeof data.model === 'string' ? data.model : (env.MODEL || DEFAULTS.MODEL),
    choices: [{ message: { content }, finish_reason: data.choices[0].finish_reason ?? null }],
    usage: { prompt_tokens: usage.prompt_tokens, completion_tokens: usage.completion_tokens, total_tokens: usage.total_tokens },
    quota: { limit: perInstall, remaining: Math.max(0, perInstall - usedInstall - 1), reset_at: resetAt },
  });
}

export default { fetch: (request, env) => handle(request, env) };
