import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time

import httpx
import pytest

from backend.create_sprint2_demo import create_demo
from backend.extraction import extract
from backend.sprint2_contracts import ExtractionConfig, ExtractionResult, Sprint2File, Sprint2Report, Sprint2Request

ROOT = Path(__file__).resolve().parents[2]


def test_schema_snapshots_and_demo(tmp_path):
    versions = {ExtractionConfig: 'v2', ExtractionResult: 'v3', Sprint2Request: 'v2',
                Sprint2Report: 'v3', Sprint2File: 'v3'}
    for model, version in versions.items():
        stored = json.loads((ROOT / 'backend' / 'schemas' / f'{model.__name__}-{version}.schema.json').read_text(encoding='utf-8'))
        assert model.model_json_schema() == stored
    repo = tmp_path / 'demo'
    create_demo(repo)
    result = extract(repo)
    f = result.files[0]
    assert (f.path, f.added_lines, f.deleted_lines, f.churn, f.touching_commits) == ('sample.py', 6, 1, 7, 4)
    assert f.executable_loc == 5 and f.relative_churn == 1.2 and f.contributor_count == 2
    assert f.functions[0].raw_complexity == 2
    output = tmp_path / 'report.json'
    rows = tmp_path / 'rows.json'
    subprocess.run([sys.executable, '-m', 'backend.sprint2', '--repository', str(repo), '--output', str(output), '--dataset-output', str(rows)],
                   cwd=ROOT, check=True, capture_output=True)
    assert json.loads(output.read_text(encoding='utf-8')) == result.model_dump(mode='json')
    assert json.loads(rows.read_text(encoding='utf-8'))[0]['features']['churn'] == 7


@pytest.mark.parametrize('api_version', ['v1', 'v2'])
def test_typescript_against_real_persistent_service(tmp_path, api_version):
    node = shutil.which('node')
    if not node or not (ROOT / 'extension/out/client.js').is_file():
        pytest.skip('Compile extension before running the live integration check')
    folder = tmp_path / 'demo'
    sha = create_demo(folder)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    endpoint = f'http://127.0.0.1:{port}'
    env = {**os.environ, 'GIRA_SESSION_TOKEN': 'integration-token', 'GIRA_TEST_ENDPOINT': endpoint, 'GIRA_TEST_API_VERSION': api_version}
    database = tmp_path / 'data' / 'test.sqlite3'

    def start():
        process = subprocess.Popen([sys.executable, '-m', 'backend.sprint2_api', '--repository', str(folder), '--database', str(database), '--port', str(port)],
                                   cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            assert process.poll() is None, 'Service exited during startup'
            try:
                response = httpx.get(endpoint + '/api/v2/health', headers={'Authorization': 'Bearer integration-token'}, timeout=1)
                if response.status_code == 200:
                    return process
            except httpx.HTTPError:
                pass
            time.sleep(.1)
        process.kill()
        process.wait()
        pytest.fail('Service readiness timeout')

    def stop(process):
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)

    def scan():
        result = subprocess.run([node, str(ROOT / 'extension/test/live-client.cjs'), str(folder)],
                                cwd=ROOT, env=env, capture_output=True, text=True, encoding='utf-8', timeout=30)
        assert result.returncode == 0, result.stderr
        return json.loads(result.stdout)

    process = start()
    try:
        first = scan()['result']
        assert first['full_commit_hash'] == sha
        assert first['files'][0]['relative_churn'] == 1.2
        functions = first['functions'] if api_version == 'v1' else first['files'][0]['functions']
        assert functions[0]['raw_complexity'] == 2
        if api_version == 'v1':
            assert 'functions' not in first['files'][0]
            assert first['function_analysis']['function_analysis_status'] == 'completed'
    finally:
        stop(process)
    process = start()
    try:
        second = scan()
        assert second['result']['scan_id'] == first['scan_id']
        assert second['result'] == first
    finally:
        stop(process)
