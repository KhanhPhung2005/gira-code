"""AI fix suggestions (ai-fix-suggestions-v1) for a function GIRA rates poorly.

Mentor proposal: take a function with weak GIRA scores, send its source, the scores and a fixed prompt to an LLM,
and show a few short refactoring suggestions. The suggestions are advisory text from an external model: they are
not part of any GIRA score or ranking, and GIRA does not check that they are correct.

Provider: DeepSeek, OpenAI-compatible chat completions (https://api-docs.deepseek.com, read 2026-12-07):
POST https://api.deepseek.com/chat/completions, model `deepseek-flash`, `Authorization: Bearer <key>`.

The API key comes from the caller (the extension sends the key the user saved in VS Code SecretStorage) or from the
DEEPSEEK_API_KEY environment variable of the backend process. It is never stored, logged or returned.

Without a key, the request goes to the team's GIRA AI proxy (ai-proxy/, a Cloudflare Worker that holds the team's
DeepSeek key and allows a few free suggestions per install per day). The proxy receives only the user message; it adds
the same fixed system prompt itself.

Stdlib only (urllib), so the bundled backend needs no new dependency.
"""
import json
import re
import os
import socket
import time
import urllib.error
import urllib.request

POLICY = "ai-fix-suggestions-v1"
STATUS = "advisory_external_model"
DEFAULT_BASE_URL = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-flash"
KEY_ENV = "DEEPSEEK_API_KEY"
MODEL_ENV = "GIRA_AI_MODEL"
BASE_URL_ENV = "GIRA_AI_BASE_URL"
PROXY_URL_ENV = "GIRA_AI_PROXY_URL"
INSTALL_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
DEFAULT_TIMEOUT_SECONDS = 45.0
# One click should give an answer: temporary failures are retried inside one time budget. The GIRA AI service only
# counts successful answers, so a retry never uses up a free suggestion.
MAX_ATTEMPTS = 3
TOTAL_BUDGET_SECONDS = 100.0
RETRY_CODES = frozenset({"AI_TIMEOUT", "AI_NETWORK_ERROR", "AI_UPSTREAM_UNAVAILABLE", "AI_EMPTY_RESPONSE",
                         "AI_INVALID_RESPONSE", "AI_RATE_LIMITED"})
MAX_SOURCE_LINES = 400
MAX_SOURCE_CHARS = 24000
MAX_OUTPUT_TOKENS = 700
MAX_SUGGESTIONS = 6
MAX_SUGGESTION_CHARS = 600
MAX_RESPONSE_BYTES = 1024 * 1024

# Thresholds used to say why a function is weak. Complexity follows gira.complexityWarningThreshold (default 15);
# the percentile follows function-complexity-percentile-v1 (top 10% of functions in the scan).
HIGH_PERCENTILE = 0.90
LONG_FUNCTION_LINES = 51

SYSTEM_PROMPT = (
    "You are a senior Python reviewer. You receive one Python function and the static measurements a code-review "
    "tool (GIRA) reported for it. Give short, concrete refactoring suggestions that address those measurements: "
    "lower cyclomatic complexity, shorten the function, reduce nesting, make the code easier to test.\n"
    "Rules:\n"
    "- Answer with 3 to 5 bullet points, most valuable first. Write every bullet in exactly this form:\n"
    "  - **<short imperative title, at most 8 words>** (lines <first>-<last>): <one or two sentences>\n"
    "  Use the line numbers shown on the left of the source. Leave out the \"(lines ...)\" part only when the "
    "suggestion is about the whole function.\n"
    "- Name the exact branches or variables you mean; suggest a concrete technique (extract function, "
    "guard clause, lookup table, early return, split responsibilities, and so on).\n"
    "- Keep the behaviour the same. If a change could alter behaviour, explain how and end the bullet with "
    "\"(behaviour risk)\".\n"
    "- Do not rewrite the whole function and do not add any text before or after the bullets.\n"
    "- The measurements are review hints, not proof of a bug; do not claim the function has a defect unless the "
    "code clearly shows one."
)


class AiSuggestionError(Exception):
    """An expected failure with a stable code and a message that can be shown to the user."""

    def __init__(self, code, message, status_code=502, retryable=False):
        super().__init__(message)
        self.code = code
        self.status_code = status_code
        self.retryable = retryable


def resolve_api_key(request_key=None, environ=None, required=True):
    """The key sent by the caller wins; otherwise the backend environment. Without a key: None, or AI_KEY_MISSING
    when `required`."""
    environ = os.environ if environ is None else environ
    for candidate in (request_key, environ.get(KEY_ENV)):
        if isinstance(candidate, str) and candidate.strip():
            key = candidate.strip()
            if not key.isascii() or any(ord(c) < 33 or ord(c) > 126 for c in key):
                raise AiSuggestionError("AI_KEY_INVALID", "The DeepSeek API key contains spaces or invisible characters. "
                                        "Copy the key again and save it with 'GIRA: Set DeepSeek API Key'.", 400)
            return key
    if not required:
        return None
    raise AiSuggestionError("AI_KEY_MISSING", "No DeepSeek API key. Run 'GIRA: Set DeepSeek API Key' in VS Code, "
                            f"or set the {KEY_ENV} environment variable before starting the backend.", 400)


def resolve_route(request_key=None, proxy_url=None, install_id=None, environ=None):
    """Where to send the request: ("direct", key) with the user's own key, else ("proxy", url, install_id) through the
    team's GIRA AI proxy. Raises AI_KEY_MISSING when there is neither a key nor a proxy."""
    environ = os.environ if environ is None else environ
    key = resolve_api_key(request_key, environ, required=False)
    if key:
        return ("direct", key)
    url = (proxy_url or environ.get(PROXY_URL_ENV) or "").strip().rstrip("/")
    if not url:
        raise AiSuggestionError("AI_KEY_MISSING", "No DeepSeek API key and no GIRA AI service is configured. Run "
                                "'GIRA: Set DeepSeek API Key' in VS Code.", 400)
    if not url.startswith("https://") or any(c.isspace() for c in url):
        raise AiSuggestionError("AI_CONFIG_INVALID", "The GIRA AI service URL (gira.ai.proxyUrl) must be an https URL.", 400)
    install = (install_id or "").strip().lower()
    if not INSTALL_ID.match(install):
        raise AiSuggestionError("AI_CONFIG_INVALID", "The extension did not send a valid install id for the GIRA AI "
                                "service. Update GIRA and try again.", 400)
    return ("proxy", url, install)


def function_source(content, start_line, end_line):
    """The function's lines (1-based, inclusive), capped so one request stays small. Returns (text, truncated)."""
    lines = content.splitlines()
    if start_line < 1 or end_line < start_line or start_line > len(lines):
        raise AiSuggestionError("FUNCTION_SOURCE_MISMATCH", "The function's lines are not in the scanned file.", 409)
    selected = lines[start_line - 1:min(end_line, len(lines))]
    truncated = False
    if len(selected) > MAX_SOURCE_LINES:
        selected, truncated = selected[:MAX_SOURCE_LINES], True
    text = "\n".join(f"{start_line + i:>5} | {line}" for i, line in enumerate(selected))
    if len(text) > MAX_SOURCE_CHARS:
        text, truncated = text[:MAX_SOURCE_CHARS], True
    return text, truncated


def assessment(function, complexity_threshold=15, file_health=None, file_priority=None, findings=()):
    """Facts GIRA measured for this function and the reasons it is rated poorly. Pure function.

    function: a scan function record. file_health: {score, level, findings} from code-health-rules-v1 or None.
    file_priority: {rank, total, top} from the churn review priority or None. findings: code-findings items
    inside the function's lines.
    """
    complexity = function.get("raw_complexity")
    percentile = function.get("priority_percentile")
    length = function["end_line"] - function["start_line"] + 1
    reasons = []
    if isinstance(complexity, int) and complexity >= complexity_threshold:
        reasons.append(f"cyclomatic complexity {complexity} is at or above the warning threshold {complexity_threshold}")
    if isinstance(percentile, (int, float)) and percentile >= HIGH_PERCENTILE:
        reasons.append(f"more complex than or as complex as {round(percentile * 100)}% of functions in the repository scan")
    if length >= LONG_FUNCTION_LINES:
        reasons.append(f"long function ({length} lines)")
    health_rules = []
    if file_health and isinstance(file_health.get("score"), (int, float)):
        for item in file_health.get("findings", []):
            if item.get("function") in (None, function["qualified_name"]):
                health_rules.append(f"{item['rule_id']} (value {item['value']}, threshold {item['threshold']})")
        if file_health.get("level") in ("warning", "alert"):
            reasons.append(f"containing file Code Health {file_health['score']}/10 ({file_health['level']})")
    if file_priority and file_priority.get("top"):
        reasons.append(f"containing file is in the top 20% by change churn (rank {file_priority['rank']}"
                       f" of {file_priority['total']}), so it changes often")
    notes = [f"{item['rule_id']} at lines {item['start_line']}-{item['end_line']}: {item['message']}"
             for item in findings if item.get("rule_id") != "GIRA_COMPLEX_FUNCTION"]
    return dict(qualified_name=function["qualified_name"], start_line=function["start_line"],
                end_line=function["end_line"], length_lines=length, raw_complexity=complexity,
                priority_percentile=percentile, complexity_threshold=complexity_threshold,
                file_code_health=None if not file_health else file_health.get("score"),
                file_code_health_level=None if not file_health else file_health.get("level"),
                file_churn_top20=None if not file_priority else bool(file_priority.get("top")),
                code_health_rules=health_rules, static_findings=notes, reasons=reasons,
                low_scoring=bool(reasons))


def build_messages(path, facts, source_text, truncated=False):
    """Chat messages: the fixed system prompt, then the function's facts and its numbered source."""
    def fmt(value):
        return "not measured" if value is None else value
    lines = [
        f"File: {path}",
        f"Function: {facts['qualified_name']} (lines {facts['start_line']}-{facts['end_line']}, {facts['length_lines']} lines)",
        "GIRA measurements:",
        f"- Cyclomatic complexity (decision points + 1): {fmt(facts['raw_complexity'])}"
        f" (warning threshold {facts['complexity_threshold']})",
        f"- Complexity percentile within the scan: {fmt(facts['priority_percentile'])}",
        f"- Containing file Code Health (1-10, rule based): {fmt(facts['file_code_health'])}",
        f"- Containing file in the churn top 20%: {fmt(facts['file_churn_top20'])}",
    ]
    if facts["code_health_rules"]:
        lines.append("- Code Health rules triggered: " + "; ".join(facts["code_health_rules"]))
    for note in facts["static_findings"]:
        lines.append(f"- Static finding: {note}")
    lines.append("Why GIRA rates it poorly: " + ("; ".join(facts["reasons"]) or "no weak score; give general review advice"))
    lines.append("")
    lines.append("Source (line numbers on the left" + (", truncated" if truncated else "") + "):")
    lines.append("```python")
    lines.append(source_text)
    lines.append("```")
    return [dict(role="system", content=SYSTEM_PROMPT), dict(role="user", content="\n".join(lines))]


def parse_suggestions(text):
    """Bullet points from the model's answer: at most MAX_SUGGESTIONS, each trimmed. Falls back to paragraphs."""
    items, current = [], None
    for raw in (text or "").splitlines():
        line = raw.strip()
        bullet = next((line[len(p):].strip() for p in ("- ", "* ", "• ") if line.startswith(p)), None)
        if bullet is None and len(line) > 2 and line[0].isdigit() and line[1:3] in (". ", ") "):
            bullet = line[3:].strip()
        if bullet is not None:
            current = bullet
            items.append(current)
        elif line and items:
            items[-1] = f"{items[-1]} {line}"
        elif line:
            items.append(line)
    cleaned = []
    for item in items:
        item = item.strip()
        if not item:
            continue
        cleaned.append(item if len(item) <= MAX_SUGGESTION_CHARS else item[:MAX_SUGGESTION_CHARS - 1].rstrip() + "…")
        if len(cleaned) == MAX_SUGGESTIONS:
            break
    return cleaned


_ITEM = re.compile(r"^\*\*(?P<title>[^*]{1,200})\*\*\s*"
                   r"(?:\(\s*(?:lines?|L)\s*(?P<first>\d+)(?:\s*[-–—]\s*L?(?P<last>\d+))?\s*\))?\s*[:.\-–—]?\s*(?P<detail>.*)$",
                   re.IGNORECASE | re.DOTALL)
_RISK = re.compile(r"\s*\(\s*behaviou?r risk\s*\)\s*\.?\s*$", re.IGNORECASE)


def structure_suggestions(suggestions, start_line, end_line):
    """Split each `- **Title** (lines a-b): detail (behaviour risk)` bullet into fields. Pure function.

    Line ranges outside the function are dropped (the model saw only these lines). A bullet that does not follow
    the format keeps its whole text as the detail, with no title.
    """
    items = []
    for text in suggestions:
        match = _ITEM.match(text)
        title, lines, detail = None, None, text
        if match and match["detail"].strip():
            title, detail = match["title"].strip(), match["detail"].strip()
            if match["first"]:
                first = int(match["first"])
                last = int(match["last"]) if match["last"] else first
                if start_line <= first <= last <= end_line:
                    lines = [first, last]
        risk = bool(_RISK.search(detail))
        items.append(dict(title=title, lines=lines, detail=_RISK.sub("", detail).strip() or detail, behaviour_risk=risk))
    return items


def _upstream_error(status, detail):
    if status == 401:
        return AiSuggestionError("AI_AUTH_FAILED", "DeepSeek rejected the API key (HTTP 401). Check the key and save it "
                                 "again with 'GIRA: Set DeepSeek API Key'.", 502)
    if status == 402:
        return AiSuggestionError("AI_INSUFFICIENT_BALANCE", "The DeepSeek account has no balance left (HTTP 402). "
                                 "Top up the account and try again.", 502)
    if status == 429:
        return AiSuggestionError("AI_RATE_LIMITED", "DeepSeek rate limit reached (HTTP 429). Wait a moment and try again.",
                                 429, retryable=True)
    if status in (500, 502, 503, 504):
        return AiSuggestionError("AI_UPSTREAM_UNAVAILABLE", f"DeepSeek is unavailable or overloaded (HTTP {status}). "
                                 "Try again later.", 502, retryable=True)
    suffix = f": {detail}" if detail else ""
    return AiSuggestionError("AI_UPSTREAM_ERROR", f"DeepSeek returned HTTP {status}{suffix}", 502)


def _error_detail(body):
    try:
        message = json.loads(body.decode("utf-8", "replace")).get("error", {}).get("message")
    except (ValueError, AttributeError):
        return ""
    return message[:300] if isinstance(message, str) else ""


def with_retries(call, *, attempts=MAX_ATTEMPTS, budget=TOTAL_BUDGET_SECONDS, clock=time.monotonic, sleep=time.sleep):
    """Run `call(timeout)` until it succeeds, retrying temporary failures (RETRY_CODES) within `budget` seconds.

    Returns `(result, attempts_used)`. A key, balance, quota or request error is raised at once: retrying cannot fix it.
    """
    deadline = clock() + budget
    for attempt in range(1, attempts + 1):
        try:
            return call(min(DEFAULT_TIMEOUT_SECONDS, max(1.0, deadline - clock()))), attempt
        except AiSuggestionError as exc:
            pause = 2.0 if exc.code == "AI_RATE_LIMITED" else 0.5 * attempt
            # Give up when retrying cannot help, attempts are used up, or too little time is left for a useful try.
            if exc.code not in RETRY_CODES or attempt == attempts or deadline - clock() < pause + 10:
                raise
            sleep(pause)
    raise AssertionError("unreachable")


def request_suggestions(messages, api_key, *, model=None, base_url=None, timeout=DEFAULT_TIMEOUT_SECONDS,
                        opener=urllib.request.urlopen):
    """Call DeepSeek chat completions and return (suggestions, model, usage). `opener` is replaced in tests."""
    model = model or os.environ.get(MODEL_ENV) or DEFAULT_MODEL
    base_url = (base_url or os.environ.get(BASE_URL_ENV) or DEFAULT_BASE_URL).rstrip("/")
    if not base_url.startswith("https://"):
        raise AiSuggestionError("AI_CONFIG_INVALID", "The AI base URL must use https.", 500)
    payload = dict(model=model, messages=messages, max_tokens=MAX_OUTPUT_TOKENS, temperature=0.2, stream=False,
                   thinking=dict(type="disabled"))  # short answers; thinking mode would ignore temperature
    request = urllib.request.Request(f"{base_url}/chat/completions", data=json.dumps(payload).encode("utf-8"),
                                     method="POST", headers={"Authorization": f"Bearer {api_key}",
                                                             "Content-Type": "application/json",
                                                             "Accept": "application/json"})
    try:
        with opener(request, timeout=timeout) as response:
            body = response.read(MAX_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as exc:
        try:
            detail = _error_detail(exc.read(64 * 1024))
        except Exception:  # noqa: BLE001 - the status code alone is enough to explain the error
            detail = ""
        raise _upstream_error(exc.code, detail) from None
    except (TimeoutError, socket.timeout):
        raise AiSuggestionError("AI_TIMEOUT", f"DeepSeek did not answer within {timeout:g} seconds. Try again.",
                                504, retryable=True) from None
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, (TimeoutError, socket.timeout)):
            raise AiSuggestionError("AI_TIMEOUT", f"DeepSeek did not answer within {timeout:g} seconds. Try again.",
                                    504, retryable=True) from None
        raise AiSuggestionError("AI_NETWORK_ERROR", "Could not reach DeepSeek. Check the internet connection, proxy "
                                "or firewall.", 502, retryable=True) from None
    suggestions, name, usage, cut, _data = _read_answer(body, model, "DeepSeek")
    return suggestions, name, usage, cut


def _read_answer(body, model, provider):
    """(suggestions, model, usage, answer_truncated, data) from a chat-completions shaped JSON body."""
    if len(body) > MAX_RESPONSE_BYTES:
        raise AiSuggestionError("AI_INVALID_RESPONSE", f"{provider} returned a response that is too large.", 502)
    try:
        data = json.loads(body.decode("utf-8"))
        choice = data["choices"][0]
        content = choice["message"]["content"]
        if not isinstance(content, str):
            raise TypeError
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        raise AiSuggestionError("AI_INVALID_RESPONSE", f"{provider} returned a response GIRA could not read.", 502) from None
    suggestions = parse_suggestions(content)
    if not suggestions:
        raise AiSuggestionError("AI_EMPTY_RESPONSE", f"{provider} returned no suggestions. Try again.", 502, retryable=True)
    usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
    usage = {k: usage[k] for k in ("prompt_tokens", "completion_tokens", "total_tokens") if isinstance(usage.get(k), int)}
    return suggestions, data.get("model") if isinstance(data.get("model"), str) else model, usage, \
        choice.get("finish_reason") == "length", data


PROXY_CODES = {"AI_QUOTA_EXCEEDED", "AI_SERVICE_BUSY", "AI_PROXY_UNAVAILABLE", "AI_PROXY_BAD_REQUEST", "AI_RATE_LIMITED",
               "AI_TIMEOUT", "AI_UPSTREAM_UNAVAILABLE", "AI_INVALID_RESPONSE", "AI_EMPTY_RESPONSE"}


def _proxy_error(status, body):
    """The proxy explains its own errors ({error: {code, message}}); keep the known codes and their text."""
    try:
        error = json.loads(body.decode("utf-8", "replace")).get("error", {})
        code, message = error.get("code"), error.get("message")
    except (ValueError, AttributeError):
        code, message = None, None
    retryable = status == 429 or status >= 500
    if code in PROXY_CODES and isinstance(message, str) and message.strip():
        return AiSuggestionError(code, message.strip()[:600], 429 if status == 429 else 502, retryable=retryable)
    return AiSuggestionError("AI_PROXY_UNAVAILABLE", f"The GIRA AI service returned HTTP {status}. Try again later, or "
                             "use your own key with 'GIRA: Set DeepSeek API Key'.", 502, retryable=retryable)


def _quota(data):
    quota = data.get("quota") if isinstance(data, dict) else None
    if not isinstance(quota, dict):
        return None
    out = {k: quota[k] for k in ("limit", "remaining") if isinstance(quota.get(k), int) and quota[k] >= 0}
    if isinstance(quota.get("reset_at"), str) and len(quota["reset_at"]) <= 40:
        out["reset_at"] = quota["reset_at"]
    return out or None


def request_suggestions_via_proxy(messages, proxy_url, install_id, *, timeout=DEFAULT_TIMEOUT_SECONDS,
                                  opener=urllib.request.urlopen):
    """Ask the team's GIRA AI proxy. Only the user message is sent; the proxy adds the fixed system prompt.
    Returns (suggestions, model, usage, answer_truncated, quota)."""
    user = next(m["content"] for m in messages if m["role"] == "user")
    request = urllib.request.Request(f"{proxy_url}/v1/suggestions", method="POST",
                                     data=json.dumps(dict(policy=POLICY, user=user)).encode("utf-8"),
                                     headers={"Content-Type": "application/json", "Accept": "application/json",
                                              # Cloudflare refuses urllib's default User-Agent (error 1010).
                                              "User-Agent": f"GIRA-backend ({POLICY})",
                                              "X-GIRA-Install-Id": install_id})
    try:
        with opener(request, timeout=timeout) as response:
            body = response.read(MAX_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as exc:
        try:
            detail = exc.read(64 * 1024)
        except Exception:  # noqa: BLE001 - the status code alone is enough to explain the error
            detail = b""
        raise _proxy_error(exc.code, detail) from None
    except (TimeoutError, socket.timeout):
        raise AiSuggestionError("AI_TIMEOUT", f"The GIRA AI service did not answer within {timeout:g} seconds. Try again.",
                                504, retryable=True) from None
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, (TimeoutError, socket.timeout)):
            raise AiSuggestionError("AI_TIMEOUT", f"The GIRA AI service did not answer within {timeout:g} seconds. "
                                    "Try again.", 504, retryable=True) from None
        raise AiSuggestionError("AI_NETWORK_ERROR", "Could not reach the GIRA AI service. Check the internet connection, "
                                "proxy or firewall.", 502, retryable=True) from None
    suggestions, model, usage, cut, data = _read_answer(body, DEFAULT_MODEL, "The GIRA AI service")
    return suggestions, model, usage, cut, _quota(data)
