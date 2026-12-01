"""Public Sprint 2 contract regression tests; independent of the unchanged frontend."""
import json
from pathlib import Path
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.tests.test_sprint2 import repo, AUTH
from backend.sprint2_api import create_app, repository_identity
from backend.sprint2_contracts import ExtractionConfig
from backend.static_python import analyze_source
from backend.function_pages import FunctionPageResponse, ResultManifest


def scan(client, folder, **extra):
    response = client.post('/api/v1/scans', json=dict(repository_id=str(repository_identity(folder)),
        revision='HEAD', model_id='git-metrics-only', configuration_id='python-sprint2-v2', **extra))
    assert response.status_code == 202, response.text
    return response.json()['status_url']


def test_paging_manifest_auth_and_cursor(repo, tmp_path):
    folder, _, commit = repo
    commit(''.join(f'def fn_{i}():\n    return {i}\n' for i in range(103)), '2026-01-01T00:00:00Z')
    db = tmp_path / 'pages.sqlite3'
    with TestClient(create_app(folder, 'test-token', db), headers=AUTH) as client:
        assert client.get('/api/v1/health').json()['engine_mode'] == 'git-python-sprint2'
        assert client.get('/api/v1/health').json()['api_version'] == 'v1'
        url = scan(client, folder)
        assert url.startswith('/api/v1/')
        manifest = client.get(url + '/result').json()
        assert manifest['result_schema_version'] == 'git-report-s2-v4'
        assert 'commits' not in manifest and 'functions' not in manifest['files'][0]
        assert 'changes' not in manifest['files'][0]
        page = client.get(url + '/functions').json()
        assert len(page['items']) == 100 and page['total_functions'] == 103
        assert page['next_cursor'] and page['function_analysis_status'] == 'completed'
        last = client.get(url + '/functions', params={'cursor': page['next_cursor']}).json()
        assert len(last['items']) == 3 and last['next_cursor'] is None
        assert [f['qualified_name'] for f in page['items'] + last['items']] == [f'fn_{i}' for i in range(103)]
        assert len(client.get(url + '/functions?limit=1').json()['items']) == 1
        assert len(client.get(url + '/functions?limit=500').json()['items']) == 103
        for limit in ('0', '-1', '501', 'abc', '1.5'):
            assert client.get(url + '/functions', params={'limit': limit}).status_code == 422
        for cursor in ('invalid', '', page['next_cursor'][:-2] + 'xx'):
            assert client.get(url + '/functions', params={'cursor': cursor}).status_code == 422
        second = scan(client, folder, reuse_completed=False)
        assert client.get(second + '/functions', params={'cursor': page['next_cursor']}).status_code == 422
        assert client.get(url + '/functions', headers={'Authorization': 'Bearer wrong'}).status_code == 401
        assert client.get('/api/v1/scans/missing/functions').status_code == 404
        assert client.get(url.replace('/v1/', '/v2/') + '/result').json()['files'][0]['functions']
    # A signed cursor remains usable across a service restart with the same token/report.
    with TestClient(create_app(folder, 'test-token', db), headers=AUTH) as client:
        assert client.get(url + '/functions', params={'cursor': page['next_cursor']}).json() == last


@pytest.mark.parametrize('body,path,config,status,reason,counts', [
    ('x=1\n', 'sample.py', None, 'completed', 'NO_FUNCTIONS', (1, 1, 0, 0, 0)),
    ('text\n', 'readme.txt', None, 'not_run', 'NO_PYTHON_FILES', (0, 0, 0, 0, 0)),
    ('def broken(:\n', 'sample.py', None, 'failed', 'ALL_FILES_SYNTAX_ERROR', (1, 0, 1, 1, 0)),
    ('x=1\n', 'sample.py', ExtractionConfig(max_blob_bytes=1), 'not_run', 'ALL_FILES_SKIPPED', (0, 0, 0, 0, 1)),
])
def test_states(repo, tmp_path, body, path, config, status, reason, counts):
    folder, _, commit = repo
    commit(body, '2026-01-01T00:00:00Z', path=path)
    with TestClient(create_app(folder, 'test-token', tmp_path / 'states.db', config), headers=AUTH) as client:
        url = scan(client, folder)
        assert client.get(url).json()['status'] == 'completed'
        response = client.get(url + '/functions')
        assert response.status_code == 200
        page = response.json()
        assert page['function_analysis_status'] == status and page['reason'] == reason
        assert tuple(page[k] for k in ('attempted_files', 'parsed_files', 'failed_files', 'syntax_error_files', 'skipped_files')) == counts
        assert page['items'] == []
        manifest = client.get(url + '/result').json()
        assert manifest['function_analysis']['function_analysis_status'] == status


def test_partial_and_not_ready(repo, tmp_path):
    folder, _, commit = repo
    commit('def f():\n    pass\n', '2026-01-01T00:00:00Z')
    commit('def broken(:\n', '2026-01-02T00:00:00Z', path='broken.py')
    app = create_app(folder, 'test-token', tmp_path / 'partial.db')
    with TestClient(app, headers=AUTH) as client:
        url = scan(client, folder)
        page = client.get(url + '/functions').json()
        assert page['function_analysis_status'] == 'partial'
        assert page['syntax_error_files'] == 1 and len(page['items']) == 1
        warning = next(w for w in page['warnings'] if w['code'] == 'FUNCTION_PARSE_ERROR')
        assert warning['file_path'] == 'broken.py' and warning['next_action']
        sid = str(uuid4())
        app.state.store.reserve(sid, repository_identity(folder), 'a'*40, 'schema', 'config', 'key', {}, {},
            dict(scan_id=sid, status='running', processed_files=0, warnings=[]))
        assert client.get(f'/api/v1/scans/{sid}/functions').status_code == 409


def test_recursion_is_not_syntax(repo, tmp_path, monkeypatch):
    folder, _, commit = repo
    commit('x=1\n', '2026-01-01T00:00:00Z')
    def fail(*args, **kwargs):
        raise RecursionError()
    monkeypatch.setattr('backend.static_python.ast.parse', fail)
    with TestClient(create_app(folder, 'test-token', tmp_path / 'recursion.db'), headers=AUTH) as client:
        url = scan(client, folder)
        page = client.get(url + '/functions').json()
        assert page['function_analysis_status'] == 'failed'
        assert page['syntax_error_files'] == 0 and page['failed_files'] == 1
        assert any(w['code'] == 'SOURCE_RECURSION_LIMIT' for w in page['warnings'])


def test_evidence_contract_and_snapshots(repo, tmp_path):
    folder, _, commit = repo
    commit('def same():\n    pass\ndef same():\n    pass\n', '2026-01-01T00:00:00Z')
    with TestClient(create_app(folder, 'test-token', tmp_path / 'evidence.db'), headers=AUTH) as client:
        page = client.get(scan(client, folder) + '/functions').json()
    assert [f['definition_index'] for f in page['items']] == [1, 2]
    # Two equally simple functions share the top rule-based percentile (not an ML score).
    assert [f['priority_percentile'] for f in page['items']] == [1.0, 1.0]
    assert page['priority_policy'] == 'function-complexity-percentile-v1'
    for field, value in [('name', 'mock'), ('unit', 'unknown'), ('value', True), ('source_revision', 'b'*40)]:
        bad = json.loads(json.dumps(page))
        bad['items'][0]['evidence'][0][field] = value
        with pytest.raises(ValidationError):
            FunctionPageResponse.model_validate_json(json.dumps(bad))
    for model, name in ((FunctionPageResponse, 'FunctionPageResponse-v1'), (ResultManifest, 'ResultManifest-v4')):
        stored = Path(__file__).resolve().parents[1] / 'schemas' / f'{name}.schema.json'
        assert json.loads(stored.read_text(encoding='utf-8')) == model.model_json_schema()


def test_old_report_requires_rescan_for_new_contract(repo, tmp_path):
    folder, _, commit = repo
    commit('x=1\n', '2026-01-01T00:00:00Z')
    app = create_app(folder, 'test-token', tmp_path / 'old.db')
    with TestClient(app, headers=AUTH) as client:
        url = scan(client, folder)
        sid = url.rsplit('/', 1)[1]
        row = app.state.store.get(sid, repository_identity(folder))
        row['result']['extractor_version'] = 'git-python-s2-1'
        app.state.store.update(sid, row['status'], row['result'])
        for suffix in ('/result', '/functions'):
            response = client.get(url + suffix)
            assert response.status_code == 409
            assert response.json()['error']['code'] == 'RESCAN_REQUIRED'
        assert client.get(url.replace('/v1/', '/v2/') + '/result').status_code == 200
