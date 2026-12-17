"""The free GIRA AI service (ai-proxy/): routing, request shape, quota and errors."""
import json
import re
import socket
import urllib.error
from pathlib import Path

import pytest

from backend import ai_suggestions as ai
from backend.tests.test_ai_suggestions import (CONTENT, FUNCTION, Recorder, completion, first_function,  # noqa: F401
                                               http_error, messages)
from backend.tests.test_bugfix_labels import service  # noqa: F401  (pytest fixture)

INSTALL = "0f8fad5b-d9cb-469f-a165-70867728950e"
PROXY = "https://gira-ai.example.workers.dev"
WORKER = Path(__file__).resolve().parents[2] / "ai-proxy" / "src" / "worker.js"


def proxied(**quota):
    return {**completion(), "quota": quota or dict(limit=20, remaining=19, reset_at="2026-12-11T00:00:00.000Z")}


def test_own_key_wins_then_proxy_then_missing():
    assert ai.resolve_route("sk-own", PROXY, INSTALL, environ={}) == ("direct", "sk-own")
    assert ai.resolve_route(None, None, INSTALL, environ={ai.KEY_ENV: "sk-env", ai.PROXY_URL_ENV: PROXY}) == ("direct", "sk-env")
    assert ai.resolve_route(None, PROXY + "/", INSTALL.upper(), environ={}) == ("proxy", PROXY, INSTALL)
    assert ai.resolve_route(None, None, INSTALL, environ={ai.PROXY_URL_ENV: PROXY}) == ("proxy", PROXY, INSTALL)
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.resolve_route(None, None, INSTALL, environ={})
    assert exc.value.code == "AI_KEY_MISSING"


@pytest.mark.parametrize("url, install", [("http://gira-ai.example", INSTALL), ("https://a b", INSTALL), (PROXY, "x"), (PROXY, None)])
def test_proxy_needs_https_and_a_valid_install_id(url, install):
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.resolve_route(None, url, install, environ={})
    assert exc.value.code == "AI_CONFIG_INVALID"


def test_proxy_gets_only_the_user_message_and_no_key():
    opener = Recorder(proxied())
    suggestions, model, usage, cut, quota = ai.request_suggestions_via_proxy(messages(), PROXY, INSTALL, opener=opener, timeout=9)
    request, timeout = opener.requests[0]
    sent = json.loads(request.data)
    assert request.full_url == PROXY + "/v1/suggestions" and timeout == 9
    assert request.get_header("X-gira-install-id") == INSTALL and request.get_header("Authorization") is None
    assert request.get_header("User-agent").startswith("GIRA-backend")
    assert set(sent) == {"policy", "user"} and sent["policy"] == ai.POLICY
    assert sent["user"] == messages()[1]["content"] and ai.SYSTEM_PROMPT not in sent["user"]
    assert len(suggestions) == 3 and model == "deepseek-flash" and usage["total_tokens"] == 500 and cut is False
    assert quota == dict(limit=20, remaining=19, reset_at="2026-12-11T00:00:00.000Z")


@pytest.mark.parametrize("status, code", [(429, "AI_QUOTA_EXCEEDED"), (429, "AI_SERVICE_BUSY"), (503, "AI_PROXY_UNAVAILABLE")])
def test_proxy_errors_keep_their_code_and_message(status, code):
    body = json.dumps({"error": {"code": code, "message": "Explained by the proxy."}}).encode()
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions_via_proxy(messages(), PROXY, INSTALL, opener=Recorder(http_error(status, body)))
    assert exc.value.code == code and str(exc.value) == "Explained by the proxy." and exc.value.retryable


def test_unknown_proxy_errors_and_network_failures():
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions_via_proxy(messages(), PROXY, INSTALL, opener=Recorder(http_error(500, b"<html>")))
    assert exc.value.code == "AI_PROXY_UNAVAILABLE"
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions_via_proxy(messages(), PROXY, INSTALL, opener=Recorder(urllib.error.URLError("no dns")))
    assert exc.value.code == "AI_NETWORK_ERROR"
    with pytest.raises(ai.AiSuggestionError) as exc:
        ai.request_suggestions_via_proxy(messages(), PROXY, INSTALL, opener=Recorder(socket.timeout("slow")), timeout=2)
    assert exc.value.code == "AI_TIMEOUT"


def test_worker_uses_the_same_system_prompt():
    source = WORKER.read_text(encoding="utf-8")
    block = source.replace("\r\n", "\n").split("export const SYSTEM_PROMPT =", 1)[1].split('";\n', 1)[0] + '"'
    worker_prompt = "".join(json.loads(part) for part in re.findall(r'"(?:[^"\\]|\\.)*"', block))
    assert worker_prompt == ai.SYSTEM_PROMPT


def test_route_uses_the_proxy_without_a_key(service, monkeypatch):  # noqa: F811
    client, url, _ = service()
    fn = first_function(client, url)
    opener = Recorder(proxied())
    monkeypatch.setattr(ai.request_suggestions_via_proxy, "__kwdefaults__",
                        {**ai.request_suggestions_via_proxy.__kwdefaults__, "opener": opener})
    monkeypatch.delenv(ai.KEY_ENV, raising=False)
    monkeypatch.delenv(ai.PROXY_URL_ENV, raising=False)
    body = dict(path=fn["file_path"], qualified_name=fn["qualified_name"], start_line=fn["start_line"])
    response = client.post(url + "/ai-suggestions", json=body, headers={"X-GIRA-AI-Proxy": PROXY, "X-GIRA-Install-Id": INSTALL})
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["via"] == "gira_proxy" and data["quota"]["remaining"] == 19 and len(data["items"]) == 3
    assert f"Function: {fn['qualified_name']}" in json.loads(opener.requests[0][0].data)["user"]
    quota = json.dumps({"error": {"code": "AI_QUOTA_EXCEEDED", "message": "All 20 used."}}).encode()
    monkeypatch.setattr(ai.request_suggestions_via_proxy, "__kwdefaults__",
                        {**ai.request_suggestions_via_proxy.__kwdefaults__, "opener": Recorder(http_error(429, quota))})
    limited = client.post(url + "/ai-suggestions", json=body, headers={"X-GIRA-AI-Proxy": PROXY, "X-GIRA-Install-Id": INSTALL})
    assert limited.status_code == 429 and limited.json()["error"] == {**limited.json()["error"], "code": "AI_QUOTA_EXCEEDED",
                                                                      "message": "All 20 used.", "retryable": True}
