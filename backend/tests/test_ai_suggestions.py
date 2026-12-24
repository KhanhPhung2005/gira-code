"""AI fix suggestions (ai-fix-suggestions-v1). Every DeepSeek call is mocked: no test reaches the network."""
import io
import json
import socket
import urllib.error

import pytest

from backend import ai_suggestions as ai
from backend.tests.test_bugfix_labels import service  # noqa: F401  (pytest fixture)

FUNCTION = dict(qualified_name="pkg.app.route", start_line=3, end_line=60, raw_complexity=22,
                priority_percentile=0.97, eligibility="eligible")
CONTENT = "import os\n\n" + "".join(f"line_{i} = {i}\n" for i in range(3, 80))
ANSWER = ("- Extract the validation branch at lines 10-24 into `validate_request()` to cut complexity.\n"
          "- Replace the if/elif chain at lines 30-45 with a dict lookup.\n"
          "  Behaviour stays the same for known keys.\n"
          "- Return early when `user` is None to remove one nesting level.")


class FakeResponse:
    def __init__(self, payload):
        self.body = payload if isinstance(payload, bytes) else json.dumps(payload).encode("utf-8")

    def read(self, limit=-1):
        return self.body if limit < 0 else self.body[:limit]

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


def completion(content=ANSWER, finish="stop"):
    return dict(model="deepseek-flash", choices=[dict(index=0, finish_reason=finish,
                message=dict(role="assistant", content=content))],
                usage=dict(prompt_tokens=420, completion_tokens=80, total_tokens=500))


class Recorder:
    """Stands in for urllib.request.urlopen and keeps the request it was given."""

    def __init__(self, outcome):
        self.outcome, self.requests = outcome, []

    def __call__(self, request, timeout):
        self.requests.append((request, timeout))
        if isinstance(self.outcome, BaseException):
            raise self.outcome
        return FakeResponse(self.outcome)


def http_error(status, body=b'{"error": {"message": "detail from server"}}'):
    return urllib.error.HTTPError("https://api.deepseek.com/chat/completions", status, "error", {}, io.BytesIO(body))


def messages():
    facts = ai.assessment(FUNCTION, 15)
    text, truncated = ai.function_source(CONTENT, FUNCTION["start_line"], FUNCTION["end_line"])
    return ai.build_messages("pkg/app.py", facts, text, truncated)


def test_request_uses_deepseek_flash_with_bearer_key_and_parses_bullets():
    opener = Recorder(completion())
    suggestions, model, usage, cut = ai.request_suggestions(messages(), "sk-test-123", opener=opener, timeout=7)
    request, timeout = opener.requests[0]
    assert request.full_url == "https://api.deepseek.com/chat/completions" and request.get_method() == "POST"
    assert request.get_header("Authorization") == "Bearer sk-test-123" and timeout == 7
    body = json.loads(request.data)
    assert body["model"] == "deepseek-flash" and body["stream"] is False
    assert body["thinking"] == {"type": "disabled"} and body["max_tokens"] == ai.MAX_OUTPUT_TOKENS
    assert body["messages"][0] == {"role": "system", "content": ai.SYSTEM_PROMPT}
    assert len(suggestions) == 3 and suggestions[1].endswith("Behaviour stays the same for known keys.")
    assert model == "deepseek-flash" and usage["total_tokens"] == 500 and cut is False


def test_model_and_base_url_can_be_overridden_but_must_be_https(monkeypatch):
    monkeypatch.setenv(ai.MODEL_ENV, "deepseek-v4-pro")
    monkeypatch.setenv(ai.BASE_URL_ENV, "https://proxy.example/v1/")
    opener = Recorder(completion())
    ai.request_suggestions(messages(), "k", opener=opener)
    request, _ = opener.requests[0]
    assert request.full_url == "https://proxy.example/v1/chat/completions"
    assert json.loads(request.data)["model"] == "deepseek-v4-pro"
    monkeypatch.setenv(ai.BASE_URL_ENV, "http://plain.example")
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions(messages(), "k", opener=opener)
    assert exc.value.code == "AI_CONFIG_INVALID" and len(opener.requests) == 1


def test_prompt_carries_function_source_scores_and_reasons():
    system, user = messages()
    assert "3 to 5 bullet points" in system["content"]
    text = user["content"]
    assert "Function: pkg.app.route (lines 3-60, 58 lines)" in text
    assert "complexity (decision points + 1): 22" in text and "warning threshold 15" in text
    assert "cyclomatic complexity 22 is at or above the warning threshold 15" in text
    assert "97% of functions" in text and "long function (58 lines)" in text
    assert "    3 | line_3 = 3" in text and "   60 | line_60 = 60" in text and "line_61" not in text


def test_assessment_uses_health_churn_and_findings_and_flags_healthy_functions():
    health = dict(score=5.0, level="warning", findings=[
        dict(rule_id="COMPLEX_FUNCTION", value=22, threshold=15, function="pkg.app.route"),
        dict(rule_id="LONG_FUNCTION", value=90, threshold=51, function="pkg.app.other"),
        dict(rule_id="LARGE_FILE", value=600, threshold=500, function=None)])
    findings = [dict(rule_id="GIRA_UNREACHABLE_CODE", start_line=20, end_line=21, message="Code cannot run.")]
    facts = ai.assessment(FUNCTION, 15, health, dict(rank=2, total=40, top=True), findings)
    assert facts["low_scoring"] and facts["file_code_health"] == 5.0 and facts["file_churn_top20"] is True
    assert facts["code_health_rules"] == ["COMPLEX_FUNCTION (value 22, threshold 15)", "LARGE_FILE (value 600, threshold 500)"]
    assert facts["static_findings"] == ["GIRA_UNREACHABLE_CODE at lines 20-21: Code cannot run."]
    assert any("rank 2 of 40" in reason for reason in facts["reasons"])
    simple = dict(qualified_name="f", start_line=1, end_line=3, raw_complexity=1, priority_percentile=0.2)
    assert ai.assessment(simple)["low_scoring"] is False and ai.assessment(simple)["reasons"] == []


def test_source_is_capped_and_lines_must_exist():
    long = "\n".join(f"x = {i}" for i in range(1000))
    text, truncated = ai.function_source(long, 1, 1000)
    assert truncated and text.count("\n") == ai.MAX_SOURCE_LINES - 1
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.function_source("a = 1\n", 5, 9)
    assert exc.value.code == "FUNCTION_SOURCE_MISMATCH"


def test_api_key_comes_from_the_request_then_the_environment():
    assert ai.resolve_api_key(" sk-req ", {ai.KEY_ENV: "sk-env"}) == "sk-req"
    assert ai.resolve_api_key(None, {ai.KEY_ENV: "sk-env"}) == "sk-env"
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.resolve_api_key("", {})
    assert exc.value.code == "AI_KEY_MISSING" and exc.value.status_code == 400
    assert "GIRA: Set DeepSeek API Key" in str(exc.value) and ai.KEY_ENV in str(exc.value)
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.resolve_api_key("sk bad", {})
    assert exc.value.code == "AI_KEY_INVALID"


@pytest.mark.parametrize("status, code, retryable", [
    (401, "AI_AUTH_FAILED", False), (402, "AI_INSUFFICIENT_BALANCE", False), (429, "AI_RATE_LIMITED", True),
    (503, "AI_UPSTREAM_UNAVAILABLE", True), (400, "AI_UPSTREAM_ERROR", False)])
def test_http_errors_have_clear_codes(status, code, retryable):
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions(messages(), "sk-secret-key", opener=Recorder(http_error(status)))
    assert exc.value.code == code and exc.value.retryable is retryable and f"HTTP {status}" in str(exc.value)
    assert "sk-secret-key" not in str(exc.value)
    if code == "AI_UPSTREAM_ERROR":
        assert "detail from server" in str(exc.value)


@pytest.mark.parametrize("failure", [socket.timeout("timed out"), TimeoutError(),
                                     urllib.error.URLError(socket.timeout("timed out"))])
def test_timeouts_are_reported(failure):
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions(messages(), "k", opener=Recorder(failure), timeout=3)
    assert exc.value.code == "AI_TIMEOUT" and exc.value.status_code == 504 and "3 seconds" in str(exc.value)


def test_network_and_malformed_answers_are_reported():
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions(messages(), "k", opener=Recorder(urllib.error.URLError("Name or service not known")))
    assert exc.value.code == "AI_NETWORK_ERROR"
    for payload in (b"not json", {"choices": []}, {"choices": [{"message": {"content": None}}]}):
        with pytest.raises(ai.AiSuggestionError) as exc:
            ai.request_suggestions(messages(), "k", opener=Recorder(payload))
        assert exc.value.code == "AI_INVALID_RESPONSE"
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions(messages(), "k", opener=Recorder(completion("   ")))
    assert exc.value.code == "AI_EMPTY_RESPONSE"


def test_parse_suggestions_handles_numbers_plain_text_and_limits():
    assert ai.parse_suggestions("1. First\n2) Second\n* Third") == ["First", "Second", "Third"]
    assert ai.parse_suggestions("Just one paragraph.") == ["Just one paragraph."]
    many = ai.parse_suggestions("\n".join(f"- item {i}" for i in range(10)))
    assert len(many) == ai.MAX_SUGGESTIONS
    assert ai.parse_suggestions("- " + "x" * 2000)[0].endswith("…")
    _, _, _, cut = ai.request_suggestions(messages(), "k", opener=Recorder(completion(finish="length")))
    assert cut is True


def test_structured_items_split_title_lines_and_behaviour_risk():
    items = ai.structure_suggestions([
        "**Extract validation** (lines 10-24): Move the checks into `validate()`.",
        "**Use a lookup table** (line 30): Replace the chain with a dict (behaviour risk).",
        "**Return early** (lines 90-95): Out of range lines are dropped.",
        "**Split the function**: Separate parsing from saving.",
        "Plain text without a title.",
    ], 3, 60)
    assert items[0] == dict(title="Extract validation", lines=[10, 24], detail="Move the checks into `validate()`.",
                            behaviour_risk=False)
    assert items[1]["lines"] == [30, 30] and items[1]["behaviour_risk"] is True
    assert items[1]["detail"] == "Replace the chain with a dict"
    assert items[2]["lines"] is None and items[2]["title"] == "Return early"
    assert items[3] == dict(title="Split the function", lines=None, detail="Separate parsing from saving.", behaviour_risk=False)
    assert items[4] == dict(title=None, lines=None, detail="Plain text without a title.", behaviour_risk=False)
    assert "(lines <first>-<last>)" in ai.SYSTEM_PROMPT and "(behaviour risk)" in ai.SYSTEM_PROMPT


def first_function(client, url):
    items = client.get(url + "/functions").json()["items"]
    return max(items, key=lambda fn: fn["raw_complexity"] or 0)


def test_route_sends_function_from_the_pinned_scan_with_the_request_key(service, monkeypatch):  # noqa: F811
    client, url, _ = service()
    fn = first_function(client, url)
    opener = Recorder(completion())
    monkeypatch.setattr(ai.urllib.request, "urlopen", opener)
    monkeypatch.setattr(ai.request_suggestions, "__kwdefaults__", {**ai.request_suggestions.__kwdefaults__, "opener": opener})
    monkeypatch.delenv(ai.KEY_ENV, raising=False)
    body = dict(path=fn["file_path"], qualified_name=fn["qualified_name"], start_line=fn["start_line"])
    response = client.post(url + "/ai-suggestions", json=body, headers={"X-GIRA-AI-Key": "sk-from-vscode"})
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["policy"] == ai.POLICY and data["model"] == "deepseek-flash" and len(data["suggestions"]) == 3
    assert len(data["items"]) == 3 and all(set(item) == {"title", "lines", "detail", "behaviour_risk"} for item in data["items"])
    assert data["qualified_name"] == fn["qualified_name"] and data["assessment"]["raw_complexity"] == fn["raw_complexity"]
    assert "sk-from-vscode" not in response.text
    request, _ = opener.requests[0]
    assert request.get_header("Authorization") == "Bearer sk-from-vscode"
    assert f"Function: {fn['qualified_name']}" in json.loads(request.data)["messages"][1]["content"]


def test_route_errors_without_key_for_unknown_functions_and_upstream_failures(service, monkeypatch):  # noqa: F811
    client, url, _ = service()
    fn = first_function(client, url)
    monkeypatch.delenv(ai.KEY_ENV, raising=False)
    monkeypatch.delenv(ai.PROXY_URL_ENV, raising=False)
    body = dict(path=fn["file_path"], qualified_name=fn["qualified_name"], start_line=fn["start_line"])
    response = client.post(url + "/ai-suggestions", json=body)
    assert response.status_code == 400 and response.json()["error"]["code"] == "AI_KEY_MISSING"
    missing = client.post(url + "/ai-suggestions", json={**body, "qualified_name": "no.such.function"})
    assert missing.status_code == 404 and missing.json()["error"]["code"] == "FUNCTION_NOT_IN_SCAN"
    assert client.post(url + "/ai-suggestions", json={**body, "path": "nope.py"}).status_code == 404
    assert client.post(url + "/ai-suggestions", json={**body, "extra": 1}).status_code == 422
    opener = Recorder(socket.timeout("timed out"))
    monkeypatch.setattr(ai.request_suggestions, "__kwdefaults__", {**ai.request_suggestions.__kwdefaults__, "opener": opener})
    monkeypatch.setenv(ai.KEY_ENV, "sk-env")
    timed_out = client.post(url + "/ai-suggestions", json=body)
    assert timed_out.status_code == 504 and timed_out.json()["error"]["code"] == "AI_TIMEOUT"
    assert timed_out.json()["error"]["retryable"] is True
    assert len(opener.requests) == ai.MAX_ATTEMPTS  # a timeout is retried before it is reported


class Sequence(Recorder):
    """Answers with each outcome in turn."""

    def __init__(self, *outcomes):
        super().__init__(None)
        self.outcomes = list(outcomes)

    def __call__(self, request, timeout):
        self.outcome = self.outcomes.pop(0)
        return super().__call__(request, timeout)


def test_route_retries_a_temporary_failure_and_answers_in_one_click(service, monkeypatch):  # noqa: F811
    client, url, _ = service()
    fn = first_function(client, url)
    opener = Sequence(http_error(503), socket.timeout("timed out"), completion())
    monkeypatch.setattr(ai.request_suggestions, "__kwdefaults__", {**ai.request_suggestions.__kwdefaults__, "opener": opener})
    monkeypatch.setattr(ai.time, "sleep", lambda seconds: None)
    body = dict(path=fn["file_path"], qualified_name=fn["qualified_name"], start_line=fn["start_line"])
    response = client.post(url + "/ai-suggestions", json=body, headers={"X-GIRA-AI-Key": "sk-test"})
    assert response.status_code == 200, response.text
    assert response.json()["attempts"] == 3 and response.json()["suggestions"]
    assert len(opener.requests) == 3


class Clock:
    def __init__(self):
        self.now, self.pauses = 0.0, []

    def __call__(self):
        return self.now

    def sleep(self, seconds):
        self.pauses.append(seconds)
        self.now += seconds


def test_with_retries_stops_on_errors_a_retry_cannot_fix():
    for code in ("AI_AUTH_FAILED", "AI_INSUFFICIENT_BALANCE", "AI_QUOTA_EXCEEDED", "AI_PROXY_UNAVAILABLE", "AI_UPSTREAM_ERROR"):
        calls = []

        def fail(timeout, code=code):
            calls.append(timeout)
            raise ai.AiSuggestionError(code, "no", 502)
        clock = Clock()
        with pytest.raises(ai.AiSuggestionError):
            ai.with_retries(fail, clock=clock, sleep=clock.sleep)
        assert len(calls) == 1 and clock.pauses == []


def test_with_retries_keeps_within_the_time_budget():
    clock = Clock()
    timeouts = []

    def slow(timeout):
        timeouts.append(timeout)
        clock.now += timeout  # each try uses its whole timeout
        raise ai.AiSuggestionError("AI_TIMEOUT", "slow", 504, retryable=True)
    with pytest.raises(ai.AiSuggestionError) as caught:
        ai.with_retries(slow, clock=clock, sleep=clock.sleep)
    assert caught.value.code == "AI_TIMEOUT"
    assert timeouts == [ai.DEFAULT_TIMEOUT_SECONDS, ai.DEFAULT_TIMEOUT_SECONDS]  # 45 + 0.5 + 45 leaves too little for a third
    assert clock.now <= ai.TOTAL_BUDGET_SECONDS

    clock, seen = Clock(), []

    def busy_then_ok(timeout):
        seen.append(timeout)
        if len(seen) == 1:
            raise ai.AiSuggestionError("AI_RATE_LIMITED", "busy", 429, retryable=True)
        return "ok"
    assert ai.with_retries(busy_then_ok, clock=clock, sleep=clock.sleep) == ("ok", 2)
    assert clock.pauses == [2.0]
