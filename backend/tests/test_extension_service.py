"""Sprint 2 repository discovery and real TypeScript -> FastAPI integration."""
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import time

import httpx
import pytest
from fastapi.testclient import TestClient
from backend.api import create_app, DEFAULT_REPOSITORY_ID

ROOT = Path(__file__).resolve().parents[2]

@pytest.fixture
def repo(tmp_path):
    def git(*args):
        return subprocess.check_output(['git', '-C', str(tmp_path), *args], text=True).strip()
    git('init')
    git('config', 'user.name', 'GIRA Integration')
    git('config', 'user.email', 'gira@example.test')
    git('config', 'core.autocrlf', 'false')
    git('config', 'commit.gpgsign', 'false')
    (tmp_path / 'actual.py').write_text('answer = 42\n', encoding='utf-8', newline='\n')
    git('add', '.')
    git('commit', '-m', 'fixture')
    return tmp_path, git


def test_repository_binding(repo):
    folder, _ = repo
    with TestClient(create_app(folder, 'test-token')) as client:
        assert client.get('/api/v1/repository').status_code == 401
        response = client.get('/api/v1/repository', headers={'Authorization': 'Bearer test-token'})
        assert response.status_code == 200
        data = response.json()
        assert Path(data['root_path']).resolve() == folder.resolve()
        assert data['repository_id'] == str(DEFAULT_REPOSITORY_ID)
        assert data['warnings'] == []
        (folder / 'actual.py').write_text('changed = True\n')
        data = client.get('/api/v1/repository', headers={'Authorization': 'Bearer test-token'}).json()
        assert data['warnings'][0]['code'] == 'DIRTY_WORKING_TREE'


def test_repository_not_git(tmp_path):
    with TestClient(create_app(tmp_path, 'test-token')) as client:
        response = client.get('/api/v1/repository', headers={'Authorization': 'Bearer test-token'})
        assert response.status_code == 422
        assert response.json()['error']['code'] == 'WORKSPACE_NOT_GIT'


def test_typescript_client_real_backend(repo):
    node = shutil.which('node')
    if not node or not (ROOT / 'extension/out/client.js').exists():
        pytest.skip('Run npm --prefix extension run compile and install Node before integration testing')
    folder, git = repo
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    endpoint = f'http://127.0.0.1:{port}'
    token = secrets.token_urlsafe(32)
    env = {**os.environ, 'GIRA_SESSION_TOKEN': token, 'GIRA_TEST_ENDPOINT': endpoint}
    process = subprocess.Popen([sys.executable, '-m', 'backend.api', '--repository', str(folder), '--port', str(port)],
                               cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    def invoke(workspace=folder, revision='HEAD', override=None):
        return subprocess.run([node, str(ROOT / 'extension/test/live-client.cjs'), str(workspace), revision],
                              cwd=ROOT, env={**env, **(override or {})}, capture_output=True, text=True,
                              encoding='utf-8', timeout=30)
    def successful():
        response = invoke()
        assert response.returncode == 0, response.stderr
        return json.loads(response.stdout)
    try:
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            assert process.poll() is None, 'Uvicorn exited early'
            try:
                if httpx.get(endpoint + '/api/v1/health', headers={'Authorization': f'Bearer {token}'}, timeout=1).status_code == 200:
                    break
            except httpx.HTTPError:
                pass
            time.sleep(.1)
        else:
            pytest.fail('Uvicorn readiness timeout')
        first = successful()['result']
        assert first['full_commit_hash'] == git('rev-parse', 'HEAD')
        assert first['files'][0]['path'] == 'actual.py'
        assert first['files'][0]['added_lines'] == 1
        assert first['files'][0]['churn'] == 1
        assert first['files'][0]['risk_score'] is None
        second = successful()
        assert second['result']['scan_id'] == first['scan_id']
        assert any('existing result' in message for message in second['events'])  # the UI is English-only
        (folder / 'actual.py').write_text('changed = True\n')
        dirty = successful()['result']
        assert dirty['scan_id'] != first['scan_id']
        assert dirty['files'] == first['files']
        assert any(w['code'] == 'DIRTY_WORKING_TREE' for w in dirty['warnings'])
        assert invoke(revision='does-not-exist').stderr == 'REVISION_INVALID'
        assert invoke(override={'GIRA_SESSION_TOKEN': 'wrong'}).stderr == 'TOKEN_INVALID'
        assert invoke(workspace=ROOT).stderr == 'REPOSITORY_MISMATCH'
        git('rm', '-f', 'actual.py')
        git('commit', '-m', 'remove python')
        assert successful()['result']['files'] == []
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
