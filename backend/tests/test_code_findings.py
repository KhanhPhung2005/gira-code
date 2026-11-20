"""Regression tests for pinned Code Warnings."""
from fastapi.testclient import TestClient

from backend.code_findings import code_findings
from backend.sprint2_api import create_app
from backend.tests.test_function_alignment import scan
from backend.tests.test_sprint2 import AUTH, repo


def test_static_rules_do_not_execute_source(tmp_path):
    marker = tmp_path / 'must-not-exist'
    assert code_findings(f'open({str(marker)!r}, "w").write("bad")\n', []) == []
    assert not marker.exists()
    assert code_findings('return 1\n', [])[0]['rule_id'] == 'GIRA_SYNTAX_ERROR'


def test_findings_endpoint_uses_pinned_blob(repo, tmp_path):
    folder, _, commit = repo
    sha = commit('def f(x):\n    if x:\n        return 1\n    return 0\n', '2026-01-01T00:00:00Z')
    with TestClient(create_app(folder, 'test-token', tmp_path / 'findings.db'), headers=AUTH) as client:
        route = scan(client, folder)
        (folder / 'sample.py').write_text('def changed(:\n')
        response = client.get(route + '/findings', params={'path': 'sample.py', 'complexity_threshold': 2})
        assert response.status_code == 200, response.text
        result = response.json()
        assert result['full_commit_hash'] == sha
        assert result['findings_schema_version'] == 'code-findings-v1'
        assert result['items'][0]['rule_id'] == 'GIRA_COMPLEX_FUNCTION'
        assert client.get(route + '/findings', params={'path': 'sample.py'}).json()['items'] == []
        assert client.get(route + '/findings', params={'path': '../secret.py'}).status_code == 404
        assert client.get(route + '/findings', params={'path': 'sample.py', 'complexity_threshold': 0}).status_code == 422
        assert client.get(route + '/findings', params={'path': 'sample.py'}, headers={'Authorization': 'Bearer bad'}).status_code == 401


def test_unreachable_and_nested_test_rules():
    assert code_findings('def f():\n    return 1\n    x = 2\n', [])[0]['rule_id'] == 'GIRA_UNREACHABLE_CODE'
    assert code_findings('def test_outer():\n    def test_inner():\n        assert True\n', [])[0]['rule_id'] == 'GIRA_NESTED_TEST'
