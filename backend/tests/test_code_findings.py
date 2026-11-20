"""Findings must refer to scanned blobs, never execute source or infer line bugs from ML."""
from fastapi.testclient import TestClient
from backend.tests.test_sprint2 import repo, AUTH
from backend.tests.test_function_alignment import scan
from backend.sprint2_api import create_app
from backend.code_findings import code_findings


def test_static_rules_do_not_execute_source(tmp_path):
    marker = tmp_path / 'must-not-exist'
    assert code_findings(f'open({str(marker)!r}, "w").write("bad")\n', [], 15) == []
    assert not marker.exists()
    items = code_findings('return 1\n', [], 15)
    assert items[0]['rule_id'] == 'GIRA_SYNTAX_ERROR'
    assert items[0]['severity'] == 'error'
    assert 'Python ' in items[0]['message']


def test_findings_pinned_source_and_threshold(repo, tmp_path):
    folder, _, commit = repo
    sha = commit('def f(x):\n    if x:\n        return 1\n    return 0\n', '2026-01-01T00:00:00Z')
    with TestClient(create_app(folder, 'test-token', tmp_path / 'findings.db'), headers=AUTH) as client:
        route = scan(client, folder)
        (folder / 'sample.py').write_text('def changed(:\n')
        response = client.get(route + '/findings', params={'path':'sample.py','complexity_threshold':2})
        assert response.status_code == 200, response.text
        data = response.json()
        assert data['full_commit_hash'] == sha
        assert data['findings_schema_version'] == 'code-findings-v1'
        assert data['items'][0]['rule_id'] == 'GIRA_COMPLEX_FUNCTION'
        assert data['items'][0]['severity'] == 'warning'
        assert (data['items'][0]['start_line'], data['items'][0]['end_line']) == (1,4)
        assert client.get(route+'/findings',params={'path':'sample.py'}).json()['items'] == []
        assert client.get(route+'/findings',params={'path':'../secret.py'}).status_code == 404
        for threshold in ('0','1001','abc'):
            assert client.get(route+'/findings',params={'path':'sample.py','complexity_threshold':threshold}).status_code == 422
        assert client.get(route+'/findings',params={'path':'sample.py'},headers={'Authorization':'Bearer bad'}).status_code == 401


def test_syntax_error_has_real_position(repo, tmp_path):
    folder, _, commit = repo
    commit('x = 1\ndef broken(:\n    pass\n','2026-01-01T00:00:00Z')
    with TestClient(create_app(folder, 'test-token', tmp_path/'syntax.db'), headers=AUTH) as client:
        route=scan(client,folder)
        data=client.get(route+'/findings',params={'path':'sample.py'}).json()
        assert len(data['items'])==1
        assert data['items'][0]['severity']=='error'
        assert data['items'][0]['start_line']==2

def test_unreachable_discount_range_and_nested_tests():
    source = ('def calculate_discount(total,order_amount_new):\n'
              '    if total >= 50000000:\n        return 0.1\n'
              '    return 0\n    if total + order_amount_new >= 50000000:\n'
              '        return 0.1\n    return 0\n')
    findings = code_findings(source, [], 15)
    assert len(findings) == 1
    assert findings[0]['rule_id'] == 'GIRA_UNREACHABLE_CODE'
    assert findings[0]['severity'] == 'warning'
    assert (findings[0]['start_line'],findings[0]['end_line']) == (5,7)
    assert findings[0]['terminator_line'] == 4
    tests = ('def test_vip_customer():\n    assert True\n'
             '    def test_normal_customer():\n        assert True\n'
             '    def test_new_order_reaches_vip():\n        assert True\n')
    items = code_findings(tests, [], 15)
    assert [(f['rule_id'],f['start_line'],f['end_line']) for f in items] == [
        ('GIRA_NESTED_TEST',3,4),('GIRA_NESTED_TEST',5,6)]


def test_conditional_return_does_not_flag_live_code():
    source = 'def f(x):\n    if x:\n        return 1\n    return 0\n'
    assert code_findings(source, [], 15) == []
    source = 'def f():\n    try:\n        raise ValueError()\n    except ValueError:\n        pass\n    return 1\n'
    assert code_findings(source, [], 15) == []
