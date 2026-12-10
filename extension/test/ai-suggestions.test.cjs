const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { AI_KEY_SECRET, AiSuggestionError, aiErrorMessage, displayItems, lowScoringFunctions, lowScoringReasons, renderAiSuggestions, scoreTiles,
  requestAiSuggestions } = require('../out/aiSuggestions.js');

const fn = { file_path: 'pkg/app.py', qualified_name: 'pkg.app.route', start_line: 3, end_line: 60, raw_complexity: 22, priority_percentile: 0.97 };
const access = { endpoint: 'http://127.0.0.1:8765', token: 'session-token', scanId: 'scan 1' };
const result = { path: 'pkg/app.py', qualified_name: 'pkg.app.route', start_line: 3, end_line: 60, model: 'deepseek-flash',
  full_commit_hash: 'a'.repeat(40), suggestions: ['Extract `validate()` from lines 10-24.', 'Use a <dict> lookup.'],
  assessment: { raw_complexity: 22, priority_percentile: 0.97, complexity_threshold: 15, length_lines: 58, file_code_health: 5,
    file_code_health_level: 'warning', file_churn_top20: true, reasons: ['cyclomatic complexity 22 is at or above the warning threshold 15'] },
  source_truncated: false, answer_truncated: false };

function fakeFetch(respond) {
  const calls = [];
  const impl = async (url, init) => { calls.push({ url, init }); return respond(url, init); };
  return { calls, impl };
}
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('low-scoring functions: complexity threshold or top 10%, most complex first', () => {
  assert.deepEqual(lowScoringReasons(fn, 15), ['complexity 22 ≥ 15', 'top 10% most complex in the scan']);
  assert.deepEqual(lowScoringReasons({ ...fn, raw_complexity: 4, priority_percentile: 0.5 }, 15), []);
  assert.deepEqual(lowScoringReasons({ ...fn, raw_complexity: null, priority_percentile: null }, 15), []);
  const list = lowScoringFunctions([{ ...fn, raw_complexity: 3, priority_percentile: 0.1 }, { ...fn, qualified_name: 'b', raw_complexity: 30 }, fn], 15);
  assert.deepEqual(list.map(f => f.qualified_name), ['b', 'pkg.app.route']);
});

test('request posts the function to the local backend with the session token and the SecretStorage key', async () => {
  const fetch = fakeFetch(() => json(200, result));
  const out = await requestAiSuggestions(access, fn, { apiKey: 'sk-user', complexityThreshold: 12, timeoutMs: 5000, fetchImpl: fetch.impl });
  assert.equal(out.model, 'deepseek-flash');
  const { url, init } = fetch.calls[0];
  assert.equal(url, 'http://127.0.0.1:8765/api/v1/scans/scan%201/ai-suggestions');
  assert.equal(init.method, 'POST'); assert.equal(init.redirect, 'error');
  assert.equal(init.headers.Authorization, 'Bearer session-token'); assert.equal(init.headers['X-GIRA-AI-Key'], 'sk-user');
  assert.deepEqual(JSON.parse(init.body), { path: 'pkg/app.py', qualified_name: 'pkg.app.route', start_line: 3, complexity_threshold: 12 });
  assert.equal(AI_KEY_SECRET, 'ai:deepseekApiKey');
});

test('without a stored key no AI header is sent, so the backend can use DEEPSEEK_API_KEY', async () => {
  const fetch = fakeFetch(() => json(200, result));
  await requestAiSuggestions(access, fn, { complexityThreshold: 15, timeoutMs: 5000, fetchImpl: fetch.impl });
  assert.equal('X-GIRA-AI-Key' in fetch.calls[0].init.headers, false);
});

test('backend errors become clear messages', async () => {
  const cases = [
    [json(400, { error: { code: 'AI_KEY_MISSING', message: 'x' } }), 'AI_KEY_MISSING', /Set DeepSeek API Key/],
    [json(504, { error: { code: 'AI_TIMEOUT', message: 'DeepSeek did not answer within 45 seconds. Try again.' } }), 'AI_TIMEOUT', /45 seconds/],
    [json(502, { error: { code: 'AI_AUTH_FAILED', message: 'DeepSeek rejected the API key (HTTP 401).' } }), 'AI_AUTH_FAILED', /HTTP 401/],
    [json(404, { error: { code: 'HTTP_ERROR', message: 'The route or method is not available.' } }), 'ROUTE_MISSING', /Restart the backend/],
    [json(500, undefined), 'HTTP_500', /HTTP_500/],
  ];
  for (const [response, code, pattern] of cases) {
    await assert.rejects(requestAiSuggestions(access, fn, { complexityThreshold: 15, timeoutMs: 5000, fetchImpl: async () => response }),
      error => error instanceof AiSuggestionError && error.code === code && pattern.test(error.message));
  }
});

test('connection failure, timeout, cancellation and invalid payloads', async () => {
  await assert.rejects(requestAiSuggestions(access, fn, { complexityThreshold: 15, timeoutMs: 5000, fetchImpl: async () => { throw new TypeError('fetch failed'); } }),
    error => error.code === 'CONNECTION_FAILED' && /Restart Backend/.test(error.message));
  const hang = (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  await assert.rejects(requestAiSuggestions(access, fn, { complexityThreshold: 15, timeoutMs: 20, fetchImpl: hang }),
    error => error.code === 'TIMEOUT' && /did not answer in time/.test(error.message));
  const controller = new AbortController();
  const pending = requestAiSuggestions(access, fn, { complexityThreshold: 15, timeoutMs: 5000, signal: controller.signal, fetchImpl: hang });
  controller.abort();
  await assert.rejects(pending, error => error.code === 'CANCELLED');
  for (const body of [{ ...result, qualified_name: 'other' }, { ...result, suggestions: [] }, { ...result, assessment: null }, 'text',
    { ...result, items: [{ title: 't', lines: [1, 99], detail: 'd', behaviour_risk: false }] }, { ...result, items: [{ title: 't' }] }]) {
    await assert.rejects(requestAiSuggestions(access, fn, { complexityThreshold: 15, timeoutMs: 5000, fetchImpl: async () => json(200, body) }),
      error => error.code === 'INVALID_RESPONSE');
  }
});

const items = [
  { title: 'Extract <validation>', lines: [10, 24], detail: 'Move checks into `validate()`.', behaviour_risk: false },
  { title: 'Use a lookup table', lines: [30, 30], detail: 'Replace the chain.', behaviour_risk: true },
  { title: null, lines: null, detail: '<img src=x onerror=alert(1)> use `split()`', behaviour_risk: false },
];

test('score tiles colour weak scores', () => {
  const tiles = Object.fromEntries(scoreTiles(result.assessment).map(t => [t.label, t]));
  assert.deepEqual([tiles.Complexity.value, tiles.Complexity.tone], ['22', 'bad']);
  assert.deepEqual([tiles['Complexity rank'].value, tiles['Complexity rank'].tone], ['Top 3%', 'warn']);
  assert.deepEqual([tiles.Length.tone, tiles['File Code Health'].value, tiles['File Code Health'].tone], ['warn', '5/10', 'warn']);
  assert.deepEqual([tiles['File churn'].value, tiles['File churn'].tone], ['Top 20%', 'warn']);
  const calm = Object.fromEntries(scoreTiles({ ...result.assessment, raw_complexity: 4, priority_percentile: null, length_lines: 8,
    file_code_health: null, file_code_health_level: null, file_churn_top20: null }).map(t => [t.label, t.tone]));
  assert.deepEqual(calm, { Complexity: 'ok', 'Complexity rank': 'none', Length: 'ok', 'File Code Health': 'none', 'File churn': 'none' });
});

test('the panel shows numbered cards with line links, escapes model text and has no scripts', () => {
  const html = renderAiSuggestions({ ...result, items, usage: { total_tokens: 1234 } }, 'vscode-resource:');
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; use <code>split\(\)<\/code>/);
  assert.match(html, /Extract &lt;validation&gt;/);
  assert.doesNotMatch(html, /<script|<img/);
  assert.match(html, /default-src 'none'/);
  const link = encodeURIComponent(JSON.stringify(['pkg/app.py', 10]));
  assert.ok(html.includes(`href="command:gira.openReviewedSource?${link}"`));
  assert.match(html, />Lines 10–24</); assert.match(html, />Line 30</);
  assert.equal((html.match(/May change behaviour<\/span>/g) ?? []).length, 1);
  assert.equal((html.match(/<li class="card">/g) ?? []).length, 3);
  assert.match(html, /1,234 tokens/); assert.match(html, /not verified fixes/);
  assert.equal(aiErrorMessage('UNKNOWN_CODE'), 'AI suggestions failed (UNKNOWN_CODE).');
});

test('an older backend without items still renders its plain suggestions', () => {
  assert.deepEqual(displayItems(result).map(i => [i.title, i.detail]), result.suggestions.map(s => [null, s]));
});

test('manifest contributes the AI commands and settings', () => {
  const manifest = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  const commands = manifest.contributes.commands.map(c => c.command);
  for (const id of ['gira.aiSuggestions', 'gira.setDeepSeekApiKey', 'gira.clearDeepSeekApiKey']) { assert.ok(commands.includes(id), id); }
  assert.equal(manifest.contributes.configuration.properties['gira.ai.codeLens'].default, true);
  const nls = JSON.parse(readFileSync(join(__dirname, '..', 'package.nls.json'), 'utf8'));
  for (const c of manifest.contributes.commands) { const key = c.title.replace(/%/g, ''); if (c.title.startsWith('%')) { assert.ok(nls[key], key); } }
});

const { proxyUrl } = require('../out/aiSuggestions.js');
const INSTALL = '0f8fad5b-d9cb-469f-a165-70867728950e';

test('proxy URL setting: https only, no credentials, trailing slash removed', () => {
  assert.equal(proxyUrl('https://gira-ai.example.workers.dev/'), 'https://gira-ai.example.workers.dev');
  for (const bad of ['', '   ', 'http://gira-ai.example', 'https://user:pw@gira-ai.example', 'not a url', 42, undefined]) {
    assert.equal(proxyUrl(bad), undefined, String(bad));
  }
});

test('without a key the request names the GIRA AI service and the install id; with a key it does not', async () => {
  const fetch = fakeFetch(() => json(200, { ...result, via: 'gira_proxy', quota: { limit: 20, remaining: 7 } }));
  await requestAiSuggestions(access, fn, { proxyUrl: 'https://gira-ai.example', installId: INSTALL, complexityThreshold: 15, timeoutMs: 5000, fetchImpl: fetch.impl });
  assert.equal(fetch.calls[0].init.headers['X-GIRA-AI-Proxy'], 'https://gira-ai.example');
  assert.equal(fetch.calls[0].init.headers['X-GIRA-Install-Id'], INSTALL);
  assert.equal('X-GIRA-AI-Key' in fetch.calls[0].init.headers, false);
  await requestAiSuggestions(access, fn, { apiKey: 'sk-user', proxyUrl: 'https://gira-ai.example', installId: INSTALL, complexityThreshold: 15, timeoutMs: 5000, fetchImpl: fetch.impl });
  assert.equal(fetch.calls[1].init.headers['X-GIRA-AI-Key'], 'sk-user');
  assert.equal('X-GIRA-AI-Proxy' in fetch.calls[1].init.headers, false);
  assert.equal('X-GIRA-Install-Id' in fetch.calls[1].init.headers, false);
});

test('quota errors from the GIRA AI service keep their message', async () => {
  const response = json(429, { error: { code: 'AI_QUOTA_EXCEEDED', message: 'You have used all 20 free AI suggestions for today.' } });
  await assert.rejects(requestAiSuggestions(access, fn, { proxyUrl: 'https://gira-ai.example', installId: INSTALL, complexityThreshold: 15, timeoutMs: 5000, fetchImpl: async () => response }),
    error => error.code === 'AI_QUOTA_EXCEEDED' && /all 20 free/.test(error.message));
  assert.match(aiErrorMessage('AI_KEY_MISSING_NO_PROXY'), /gira\.ai\.proxyUrl/);
});

test('panel footer says when the free service answered and how many suggestions are left', () => {
  const html = renderAiSuggestions({ ...result, via: 'gira_proxy', quota: { limit: 20, remaining: 7, reset_at: '2026-12-11T00:00:00.000Z' } });
  assert.match(html, /through the free GIRA AI service/);
  assert.match(html, /7 of 20 free suggestions left today/);
  const own = renderAiSuggestions({ ...result, via: 'own_key' });
  assert.doesNotMatch(own, /free GIRA AI service|suggestions left/);
});
