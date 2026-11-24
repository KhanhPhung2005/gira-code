"""Code Health (code-health-rules-v1): rule-based 1-10 score and hotspots; never a probability or risk_score."""
import textwrap

from backend.code_health import HOTSPOT_POLICY, POLICY, STATUS, code_health, file_health
from backend.tests.test_bugfix_labels import service  # noqa: F401  (pytest fixture)


def fn(name, start, end, complexity):
    return {"qualified_name": name, "start_line": start, "end_line": end, "raw_complexity": complexity}


def test_clean_file_is_healthy_with_no_findings():
    src = "def add(a, b):\n    return a + b\n"
    out = file_health(src, [fn("add", 1, 2, 1)], executable_loc=2)
    assert out == {"score": 10.0, "level": "healthy", "reason": None, "findings": []}


def test_each_rule_uses_its_worst_function_and_fixed_thresholds():
    src = textwrap.dedent("""
        class A:
            def m(self, a, b, c, d, e, f, g):
                if a:
                    for x in b:
                        while c:
                            try:
                                with d:
                                    if e:
                                        pass
                            except Exception:
                                pass
                elif b:
                    pass
                elif c:
                    pass
        """)
    out = file_health(src, [fn("A.m", 3, 16, 12)], executable_loc=600)
    rules = {f["rule_id"]: f for f in out["findings"]}
    assert rules["DEEP_NESTING"]["value"] == 6 and rules["DEEP_NESTING"]["penalty"] == 2.0  # elif does not nest
    assert rules["COMPLEX_FUNCTION"]["value"] == 12 and rules["COMPLEX_FUNCTION"]["penalty"] == 1.0
    assert rules["MANY_PARAMETERS"]["value"] == 7 and rules["MANY_PARAMETERS"]["penalty"] == 0.5  # self excluded
    assert rules["LARGE_FILE"]["penalty"] == 1.0 and rules["LARGE_FILE"]["function"] is None
    assert "LONG_FUNCTION" not in rules  # 14 lines
    assert out["score"] == 5.5 and out["level"] == "warning"
    assert [f["penalty"] for f in out["findings"]] == sorted((f["penalty"] for f in out["findings"]), reverse=True)


def test_score_is_clamped_to_one_and_levels_follow_the_cut_points():
    long_body = "".join(f"    x{i} = {i}\n" for i in range(250))
    src = "def big(a, b, c, d, e, f, g, h, i, j):\n" + long_body
    functions = [fn("big", 1, 251, 30)] + [fn(f"f{i}", 1, 2, 12) for i in range(6)]
    out = file_health(src, functions, executable_loc=1500)
    assert out["score"] == 1.0 and out["level"] == "alert"
    assert file_health("def f():\n    pass\n", [fn("f", 1, 2, 10)], 1)["score"] == 9.0  # complexity 10 -> -1, healthy
    assert file_health("def f():\n    pass\n", [fn("f", 1, 2, 25)], 1)["score"] == 7.0  # complexity 25 -> -3, warning


def test_unparseable_source_has_no_score():
    out = file_health("def broken(:\n", [], None)
    assert out["score"] is None and out["reason"] == "SOURCE_NOT_PARSEABLE"


def test_hotspot_needs_churn_top_and_health_below_eight():
    report = {"files": [{"path": "a.py", "functions": [fn("f", 1, 2, 30)], "executable_loc": 10},
                        {"path": "b.py", "functions": [fn("g", 1, 2, 1)], "executable_loc": 10},
                        {"path": "c.py", "functions": [fn("h", 1, 2, 30)], "executable_loc": 10},
                        {"path": "d.py", "functions": [], "executable_loc": 10}]}
    sources = {"a.py": "def f():\n    pass\n", "b.py": "def g():\n    pass\n", "c.py": "def h():\n    pass\n", "d.py": None}
    out = code_health(report, sources, {"a.py": True, "b.py": True, "c.py": False, "d.py": False})
    by = {f["path"]: f for f in out["files"]}
    assert by["a.py"]["hotspot"] is True        # top churn, score 7
    assert by["b.py"]["hotspot"] is False       # top churn but healthy
    assert by["c.py"]["hotspot"] is False       # low health but not top churn
    assert out["unavailable_files"] == [{"path": "d.py", "reason": "SOURCE_UNAVAILABLE"}]
    assert out["hotspots"] == 1 and out["status"] == STATUS and out["official_risk_score_enabled"] is False
    no_history = code_health(report, sources, None)
    assert no_history["hotspot_policy"] is None and all(f["hotspot"] is None for f in no_history["files"])


def test_code_health_route_scores_every_scanned_file_and_never_sets_risk_score(service):  # noqa: F811
    client, url, _ = service()
    report = client.get(url + "/result").json()
    data = client.get(url + "/code-health").json()
    assert data["policy"] == POLICY and data["hotspot_policy"] == HOTSPOT_POLICY and data["status"] == STATUS
    assert data["official_risk_score_enabled"] is False
    scored = {f["path"] for f in data["files"]} | {u["path"] for u in data["unavailable_files"]}
    assert scored == {f["path"] for f in report["files"]}
    assert all(1 <= f["score"] <= 10 and f["hotspot"] in (True, False) for f in data["files"])
    assert client.get(url + "/code-health").json() == data  # a completed scan is immutable: cached result
    assert client.get("/api/v1/scans/00000000-0000-4000-8000-000000000000/code-health").status_code == 404
