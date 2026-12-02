"""Security warnings (bandit-v1): Bandit static analysis of the pinned Python blobs; advisory, not a ranking."""
import subprocess

import pytest

from backend import security_scan as module
from backend.security_scan import POLICY, STATUS, SecurityScanError, security_scan, test_file as is_test_file
from backend.tests.test_bugfix_labels import service  # noqa: F401  (pytest fixture)

INSECURE = b'''import subprocess
import pickle

password = "hunter2"


def run(cmd, data):
    subprocess.call(cmd, shell=True)
    eval(cmd)
    return pickle.loads(data)
'''


def test_bandit_finds_known_insecure_patterns_with_location_and_severity():
    out = security_scan({"pkg/app.py": INSECURE, "pkg/clean.py": b"def add(a, b):\n    return a + b\n"})
    assert out["status"] == STATUS and out["policy"] == POLICY and out["tool"]["name"] == "bandit"
    rules = {i["rule_id"]: i for i in out["items"]}
    assert {"B602", "B307", "B301", "B105"} <= set(rules)  # shell=True, eval, pickle.loads, hard-coded password
    assert rules["B602"]["severity"] == "high" and rules["B602"]["line"] == 8 and rules["B602"]["path"] == "pkg/app.py"
    assert rules["B307"]["line"] == 9 and rules["B105"]["line"] == 4
    assert all(i["path"] == "pkg/app.py" for i in out["items"])  # the clean file has nothing
    assert all(i["more_info"] is None or i["more_info"].startswith("https://bandit.readthedocs.io/") for i in out["items"])
    assert out["summary"]["high"] >= 1 and out["total"] == sum(out["summary"].values()) == len(out["items"])
    assert out["files_scanned"] == 2 and out["unavailable_files"] == [] and out["truncated"] is False
    order = ["high", "medium", "low"]
    assert [order.index(i["severity"]) for i in out["items"]] == sorted(order.index(i["severity"]) for i in out["items"])
    assert not any("risk_score" in key or "probability" in key for key in out)


def test_coding_cookie_is_honoured_and_unreadable_files_are_listed():
    latin = "# -*- coding: latin-1 -*-\nname = 'caf\xe9'\neval(name)\n".encode("latin-1")
    out = security_scan({"a.py": latin, "missing.py": None, "broken.py": b"def broken(:\n"})
    assert [i["rule_id"] for i in out["items"]] == ["B307"] and out["items"][0]["line"] == 3
    assert {u["path"]: u["reason"] for u in out["unavailable_files"]} == {
        "missing.py": "SOURCE_UNAVAILABLE", "broken.py": "PARSE_FAILED"}
    assert out["files_scanned"] == 1


def test_test_files_are_marked_so_the_dashboard_can_hide_them():
    assert is_test_file("tests/test_app.py") and is_test_file("pkg/conftest.py") and is_test_file("pkg/app_test.py")
    assert is_test_file("src/testing/helpers.py") and not is_test_file("pkg/attest.py") and not is_test_file("tests.py")
    out = security_scan({"tests/test_app.py": b"assert 1\n"})
    assert out["items"] and all(i["test_file"] for i in out["items"])


def test_missing_bandit_and_failures_raise_clear_errors(monkeypatch):
    monkeypatch.setattr(module, "bandit_version", lambda: None)
    with pytest.raises(SecurityScanError) as missing:
        security_scan({"a.py": b"x = 1\n"})
    assert missing.value.code == "BANDIT_NOT_INSTALLED"
    monkeypatch.setattr(module, "bandit_version", lambda: "1.9.4")

    def timeout(*_args, **_kwargs):
        raise subprocess.TimeoutExpired("bandit", 1)
    with pytest.raises(SecurityScanError) as slow:
        security_scan({"a.py": b"x = 1\n"}, runner=timeout)
    assert slow.value.code == "SECURITY_TIMEOUT"
    with pytest.raises(SecurityScanError) as crashed:
        security_scan({"a.py": b"x = 1\n"}, runner=lambda *a, **k: subprocess.CompletedProcess(a, 2))
    assert crashed.value.code == "SECURITY_FAILED"


def test_no_readable_files_skips_bandit():
    calls = []
    out = security_scan({"a.py": None}, runner=lambda *a, **k: calls.append(a))
    assert calls == [] and out["items"] == [] and out["files_scanned"] == 0


def test_security_route_covers_the_scan_and_is_cached(service):  # noqa: F811
    client, url, _ = service()
    report = client.get(url + "/result").json()
    data = client.get(url + "/security").json()
    assert data["policy"] == POLICY and data["status"] == STATUS and data["full_commit_hash"] == report["full_commit_hash"]
    paths = {f["path"] for f in report["files"]}
    assert {i["path"] for i in data["items"]} <= paths and {u["path"] for u in data["unavailable_files"]} <= paths
    assert data["files_scanned"] + len(data["unavailable_files"]) == len(paths)
    assert client.get(url + "/security").json() == data
    assert client.get("/api/v1/scans/00000000-0000-4000-8000-000000000000/security").status_code == 404


def test_security_route_reports_a_missing_bandit(service, monkeypatch):  # noqa: F811
    client, url, _ = service()
    monkeypatch.setattr(module, "bandit_version", lambda: None)
    response = client.get(url + "/security")  # the secret scan still runs without Bandit
    data = response.json()
    assert response.status_code == 200 and data["error"]["code"] == "BANDIT_NOT_INSTALLED"
    assert data["items"] == [] and data["tool"]["version"] is None and data["secrets"]["files_scanned"] > 0
