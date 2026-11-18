import json
import os
from pathlib import Path
import subprocess
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from backend.extraction import extract, dataset_rows, ExtractionError, GitReader, cache_identity
from backend.sprint2_contracts import ExtractionConfig, ExtractionResult, Sprint2File, feature_vector
from backend.sprint2_api import create_app, repository_identity
from backend.static_python import analyze_source
from backend.storage import database_owner


@pytest.fixture
def repo(tmp_path):
    folder = tmp_path / 'repo'
    folder.mkdir()
    def git(*args, date=None):
        env = dict(os.environ)
        if date:
            env.update(GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)
        return subprocess.check_output(['git', '-C', str(folder), *args], env=env).decode('utf-8').strip()
    git('init', '-b', 'main')
    git('config', 'user.name', 'Fixture')
    git('config', 'user.email', 'a@example.test')
    git('config', 'core.autocrlf', 'false')
    git('config', 'commit.gpgsign', 'false')
    def commit(body, date, path='sample.py'):
        (folder / path).parent.mkdir(parents=True, exist_ok=True)
        (folder / path).write_text(body, encoding='utf-8', newline='\n')
        git('add', '-A')
        git('commit', '-m', 'fixture', date=date)
        return git('rev-parse', 'HEAD')
    return folder, git, commit


def test_full_history_features_and_snapshot_source(repo):
    folder, git, commit = repo
    first = commit('x = 1\n', '2026-01-01T00:00:00Z')
    git('config', 'user.email', 'b@example.test')
    commit('x = 2\n', '2026-01-10T00:00:00Z')
    git('config', 'user.email', 'a@example.test')
    sha = commit('x = 2\ndef f(flag):\n    if flag:\n        return 1\n    return 0\n', '2026-01-20T00:00:00Z')
    config = ExtractionConfig()
    result = extract(folder, sha, config)
    file = result.files[0]
    assert (file.added_lines, file.deleted_lines, file.churn) == (6, 1, 7)
    assert file.loc == 5 and file.executable_loc == 5 and file.relative_churn == 1.2
    assert file.touching_commits == 3 and file.change_frequency == 3 / 19
    assert file.contributor_count == 2 and file.file_age_days == 19 and file.recency_days == 0
    assert file.functions[0].raw_complexity == 2 and file.functions[0].start_line == 2
    assert file.function_count == 1 and file.missing_flags == {}
    assert len(result.commits) == 3
    assert all(c.committed_at and c.authored_at for c in result.commits)
    assert dataset_rows(result)[0]['features'] == feature_vector(file)
    commit('future = 100\n', '2026-01-21T00:00:00Z')
    (folder / 'sample.py').write_text('dirty = 500\n')
    assert extract(folder, sha, config) == result
    assert extract(folder, first).files[0].churn == 1
    assert ExtractionResult.model_validate_json(result.model_dump_json()) == result


def test_changes_older_than_90_days_are_counted(repo):
    folder, _, commit = repo
    commit('x = 1\n', '2020-01-01T00:00:00Z')
    sha = commit('x = 2\n', '2026-01-01T00:00:00Z')
    result = extract(folder, sha)
    file = result.files[0]
    assert (file.added_lines, file.deleted_lines, file.churn, file.touching_commits) == (2, 1, 3, 2)
    assert file.file_age_days is not None
    assert file.file_age_days > 2000
    assert file.change_frequency == 2 / file.file_age_days
    assert all(change.in_window for change in file.changes)
    assert result.feature_schema_version == 'file-python-s2-v4'
    assert dataset_rows(result)[0]['features']['churn'] == 3


def test_churn_rejects_missing_line_count_without_type_error():
    values = dict(path='sample.py', blob_id='a' * 40, added_lines=None, deleted_lines=0,
                  churn=1, relative_churn=1, touching_commits=1, change_frequency=1,
                  contributor_count=1, file_age_days=0, recency_days=0, loc=1, executable_loc=1,
                  function_count=0, max_complexity=None, function_analysis_status='completed',
                  missing_flags={'added_lines': 'BINARY_DIFF', 'max_complexity': 'NO_FUNCTIONS'})
    with pytest.raises(ValueError, match='churn must equal added_lines'):
        Sprint2File.model_validate(values)


def test_m1_relative_churn_contract_matches_added_over_executable_loc():
    values = dict(path='sample.py', blob_id='a' * 40, added_lines=4, deleted_lines=1, churn=5,
                  relative_churn=0.8, touching_commits=1, change_frequency=1,
                  contributor_count=1, file_age_days=0, recency_days=0, loc=5, executable_loc=5,
                  function_count=0, max_complexity=None, function_analysis_status='completed',
                  missing_flags={'max_complexity': 'NO_FUNCTIONS'})
    Sprint2File.model_validate(values)
    values['relative_churn'] = 1.0
    with pytest.raises(ValueError, match='relative_churn must equal added_lines / executable_loc'):
        Sprint2File.model_validate(values)


def test_rename_lineage_stops_at_path_reuse(repo):
    folder, git, commit = repo
    commit('old = 1\n', '2026-01-01T00:00:00Z', 'old.py')
    git('mv', 'old.py', 'new.py')
    git('commit', '-m', 'rename', date='2026-01-02T00:00:00Z')
    commit('replacement = 1\nsecond = 2\n', '2026-01-03T00:00:00Z', 'old.py')
    files = {f.path: f for f in extract(folder).files}
    assert files['new.py'].added_lines == 1 and files['new.py'].touching_commits == 2
    assert files['old.py'].added_lines == 2 and files['old.py'].touching_commits == 1
    assert files['new.py'].changes[0].previous_path == 'old.py'


def test_delete_then_recreate_does_not_inherit_old_lifetime(repo):
    folder, git, commit = repo
    commit('x = 1\ny = 2\n', '2026-01-01T00:00:00Z')
    git('rm', 'sample.py')
    git('commit', '-m', 'delete', date='2026-01-02T00:00:00Z')
    commit('fresh = 3\n', '2026-01-03T00:00:00Z')
    f = extract(folder).files[0]
    assert f.churn == 1 and f.touching_commits == 1 and f.file_age_days == 0


def test_merge_counts_first_parent_delta_once_and_records_reachable_commits(repo):
    folder, git, commit = repo
    commit('base = 1\n', '2026-01-01T00:00:00Z')
    git('checkout', '-b', 'feature')
    side = commit('base = 1\nside = 2\n', '2026-01-02T00:00:00Z')
    git('checkout', 'main')
    commit('other = 3\n', '2026-01-03T00:00:00Z', 'other.py')
    git('merge', '--no-ff', '-m', 'merge', 'feature', date='2026-01-04T00:00:00Z')
    result = extract(folder)
    f = next(f for f in result.files if f.path == 'sample.py')
    assert f.churn == 2 and f.touching_commits == 2
    assert next(c for c in result.commits if c.commit == side).on_first_parent is False
    assert len(result.commits) == 4


def test_shallow_missing_flags_not_silent_zero(repo, tmp_path):
    folder, git, commit = repo
    commit('x = 1\n', '2026-01-01T00:00:00Z')
    commit('x = 2\n', '2026-01-02T00:00:00Z')
    shallow = tmp_path / 'shallow'
    subprocess.run(['git', 'clone', '--depth', '1', folder.as_uri(), str(shallow)], check=True, capture_output=True)
    result = extract(shallow)
    assert not result.history_complete
    assert result.files[0].churn is None and result.files[0].file_age_days is None
    assert result.files[0].missing_flags['churn'] == 'SHALLOW_HISTORY'
    assert result.files[0].loc == 1
    assert any(w.code == 'SHALLOW_HISTORY' for w in result.warnings)


def test_nonmonotonic_timestamps_are_missing(repo):
    folder, _, commit = repo
    commit('x = 1\n', '2026-01-20T00:00:00Z')
    commit('x = 2\n', '2026-01-01T00:00:00Z')
    result = extract(folder, config=ExtractionConfig(history_policy='first-parent-rename50-v1'))
    assert not result.history_complete
    assert result.files[0].missing_flags['recency_days'] == 'NON_MONOTONIC_HISTORY'


def test_scoped_clock_policy_preserves_unaffected_file_history(repo):
    folder, _, commit = repo
    commit('x = 1\n', '2026-01-20T00:00:00Z')
    commit('y = 2\n', '2026-01-01T00:00:00Z', 'other.py')
    result = extract(folder, config=ExtractionConfig(history_policy='first-parent-rename50-scoped-clock-v2'))
    files = {file.path: file for file in result.files}
    assert result.history_complete
    assert files['sample.py'].churn == 1
    assert files['sample.py'].recency_days is None
    assert files['sample.py'].missing_flags['recency_days'] == 'NON_MONOTONIC_FILE_HISTORY'
    assert all(commit.in_window for commit in result.commits)
    assert files['other.py'].churn == 1
    assert files['other.py'].recency_days == 0
    assert 'recency_days' not in files['other.py'].missing_flags
    assert any(w.code == 'NON_MONOTONIC_HISTORY' for w in result.warnings)


def test_scoped_clock_policy_keeps_counts_when_file_times_reverse(repo):
    folder, _, commit = repo
    commit('x = 1\n', '2026-01-20T00:00:00Z')
    commit('x = 2\n', '2026-01-01T00:00:00Z')
    result = extract(folder, config=ExtractionConfig(history_policy='first-parent-rename50-scoped-clock-v2'))
    file = result.files[0]
    assert result.history_complete
    assert file.churn == 3 and file.relative_churn == 2
    assert file.file_age_days is None and file.recency_days is None
    assert file.missing_flags['file_age_days'] == 'NON_MONOTONIC_FILE_HISTORY'


def test_scoped_clock_policy_pins_git_line_endings(repo):
    folder, git, commit = repo
    commit('x = 1\n', '2026-01-01T00:00:00Z')
    git('config', 'core.autocrlf', 'true')
    config = ExtractionConfig(history_policy='first-parent-rename50-scoped-clock-v2')
    reader = GitReader(folder, config)
    reader.validate('HEAD')
    assert reader.run('config', '--get', 'core.autocrlf').strip() == b'false'


def test_scoped_clock_policy_empty_file_has_undefined_relative_churn(repo):
    folder, _, commit = repo
    commit('', '2026-01-20T00:00:00Z')
    commit('y = 2\n', '2026-01-01T00:00:00Z', 'other.py')
    result = extract(folder, config=ExtractionConfig(history_policy='first-parent-rename50-scoped-clock-v2'))
    file = next(file for file in result.files if file.path == 'sample.py')
    assert file.executable_loc == 0
    assert file.relative_churn is None
    assert file.missing_flags['relative_churn'] == 'ZERO_EXECUTABLE_LOC'


def test_empty_binary_syntax_encoding_exclusions(repo):
    folder, git, commit = repo
    commit('', '2026-01-01T00:00:00Z', 'empty.py')
    (folder / 'broken.py').write_text('def broken(:\n', encoding='utf-8')
    (folder / 'binary.py').write_bytes(b'\x00abc')
    (folder / 'latin.py').write_bytes(b'# coding: latin-1\nname = "caf\xe9"\n')
    (folder / 'vendor').mkdir()
    (folder / 'vendor' / 'skip.py').write_text('skip=1')
    git('add', '-A')
    git('commit', '-m', 'edge files', date='2026-01-02T00:00:00Z')
    result = extract(folder)
    files = {f.path: f for f in result.files}
    assert 'vendor/skip.py' not in files
    assert files['empty.py'].loc == 0 and files['empty.py'].executable_loc == 0
    assert files['empty.py'].relative_churn is None
    assert files['empty.py'].missing_flags['relative_churn'] == 'ZERO_EXECUTABLE_LOC'
    assert files['empty.py'].function_count == 0 and files['empty.py'].missing_flags['max_complexity'] == 'NO_FUNCTIONS'
    assert files['broken.py'].function_analysis_status == 'failed'
    assert files['broken.py'].max_complexity is None
    assert files['binary.py'].loc is None and files['binary.py'].executable_loc is None and files['binary.py'].churn is None
    assert files['latin.py'].loc == 2


def test_executable_loc_excludes_blank_and_comment_only_lines():
    source = b'# comment only\n\nx = 1  # inline comment\n\n"doc-like string"\n'
    result = analyze_source(source, 'sample.py', 'a' * 40)
    assert result['loc'] == 5
    assert result['executable_loc'] == 2


def test_function_scopes_duplicates_async_and_complexity():
    source = b'''def same():
    return 1
def same():
    return 2
class C:
    @decorator
    async def method(self, xs):
        def nested(x):
            if x and x > 1:
                return 2
            return 1
        return [x for x in xs if x]
'''
    result = analyze_source(source, 'sample.py', 'a' * 40)
    functions = result['functions']
    assert [f['qualified_name'] for f in functions] == ['same', 'same', 'C.method', 'C.method.<locals>.nested']
    assert [f['definition_index'] for f in functions[:2]] == [1, 2]
    assert functions[2]['start_line'] == 7 and functions[2]['end_line'] == 12
    assert functions[2]['raw_complexity'] == 3  # comprehension loop/filter, not nested decisions
    assert functions[3]['raw_complexity'] == 3


def test_limits_and_invalid_roots(repo, tmp_path):
    folder, _, commit = repo
    with pytest.raises(ExtractionError, match='empty repositories'):
        extract(folder)
    commit('x=1\n', '2026-01-01T00:00:00Z')
    commit('x=2\n', '2026-01-02T00:00:00Z')
    with pytest.raises(ExtractionError) as exc:
        extract(folder, config=ExtractionConfig(max_commits=1))
    assert exc.value.code == 'HISTORY_LIMIT'
    with pytest.raises(ExtractionError) as exc:
        extract(folder, '--output=bad')
    assert exc.value.code == 'REVISION_INVALID'
    nested = folder / 'nested'
    nested.mkdir()
    with pytest.raises(ExtractionError) as exc:
        extract(nested)
    assert exc.value.code == 'REPOSITORY_MISMATCH'
    with pytest.raises(ExtractionError) as exc:
        extract(tmp_path)
    assert exc.value.code == 'WORKSPACE_NOT_GIT'
    limited = extract(folder, config=ExtractionConfig(max_blob_bytes=1))
    assert limited.files[0].missing_flags['loc'] == 'BLOB_TOO_LARGE'


def test_timeout(repo):
    folder, _, commit = repo
    commit('x=1\n', '2026-01-01T00:00:00Z')
    reader = GitReader(folder, ExtractionConfig())
    reader.deadline = 0
    with pytest.raises(ExtractionError) as exc:
        reader.run('status')
    assert exc.value.code == 'SCAN_TIMEOUT'


AUTH = {'Authorization': 'Bearer test-token'}


def submit(client, folder, **changes):
    return client.post('/api/v2/scans', json=dict(repository_id=str(repository_identity(folder)), revision='HEAD',
                                               model_id='git-metrics-only', configuration_id='python-sprint2-v2', **changes))


def test_persistent_api_restart_cache_and_functions(repo, tmp_path):
    folder, git, commit = repo
    sha = commit('def f(x):\n    return 1 if x else 0\n', '2026-01-01T00:00:00Z')
    db = tmp_path / 'data' / 'scans.sqlite3'
    with TestClient(create_app(folder, 'test-token', db), headers=AUTH) as client:
        assert client.get('/api/v2/health', headers={'Authorization': 'Bearer wrong'}).status_code == 401
        assert client.get('/api/v2/repository').json()['root_path'] == str(folder.resolve())
        info = client.get('/api/v1/repository').json()
        assert info['branch'] == 'main' and info['shallow'] is False
        assert info['full_commit_hash'] == sha
        assert client.get('/api/v1/health').json()['pilot_model_enabled'] is False
        accepted = submit(client, folder)
        assert accepted.status_code == 202, accepted.text
        url = accepted.json()['status_url']
        assert client.get(url).json()['status'] == 'completed'
        report = client.get(url + '/result').json()
        assert report['full_commit_hash'] == sha and report['files'][0]['functions'][0]['raw_complexity'] == 2
        assert client.get(url + '/functions').json()['items'][0]['qualified_name'] == 'f'
        source_url = accepted.json()['status_url'].replace('/api/v2/', '/api/v1/') + '/source'
        preview = client.get(source_url, params={'path': 'sample.py'})
        assert preview.status_code == 200
        assert preview.json()['content'] == 'def f(x):\n    return 1 if x else 0\n'
        assert preview.json()['full_commit_hash'] == sha
        assert client.get(source_url, params={'path': '../sample.py'}).json()['error']['code'] == 'SOURCE_NOT_IN_SCAN'
        assert client.get(source_url, params={'path': 'sample.py'}, headers={'Authorization': 'Bearer wrong'}).status_code == 401
        assert submit(client, folder).json()['reused'] is True
    with TestClient(create_app(folder, 'test-token', db), headers=AUTH) as client:
        assert client.get(url + '/result').json() == report
        assert submit(client, folder).json()['scan_id'] == accepted.json()['scan_id']
        (folder / 'sample.py').write_text('dirty = True\n')
        assert client.get(source_url, params={'path': 'sample.py'}).json()['content'] == 'def f(x):\n    return 1 if x else 0\n'
        dirty = submit(client, folder)
        assert dirty.status_code == 202
        new_report = client.get(dirty.json()['status_url'] + '/result').json()
        assert new_report['files'] == report['files']
        assert any(w['code'] == 'DIRTY_WORKING_TREE' for w in new_report['warnings'])
    with TestClient(create_app(folder, 'test-token', db, ExtractionConfig(max_commits=9999)), headers=AUTH) as client:
        assert submit(client, folder).status_code == 202


def test_api_failure_recovery_and_db_outside_repo(repo, tmp_path, monkeypatch):
    folder, _, commit = repo
    commit('x=1\n', '2026-01-01T00:00:00Z')
    with pytest.raises(ValueError, match='outside'):
        create_app(folder, 'test-token', folder / 'bad.sqlite3')
    db = tmp_path / 'db.sqlite3'
    app = create_app(folder, 'test-token', db)
    def crash(*args):
        raise ExtractionError('SOURCE_LIMIT', 'Fixture source limit')
    with TestClient(app, headers=AUTH) as client:
        monkeypatch.setattr('backend.sprint2_api.extract', crash)
        accepted = submit(client, folder).json()
        url = accepted['status_url']
        assert client.get(url).json()['error']['code'] == 'SOURCE_LIMIT'
        assert client.get(url + '/result').status_code == 409
        assert client.get('/api/v2/scans/not-found').status_code == 404
        sid = str(uuid4())
        app.state.store.reserve(sid, repository_identity(folder), 'a'*40, 'schema', 'config', 'key', {}, {},
                                dict(scan_id=sid, status='running', processed_files=0, warnings=[]))
        assert submit(client, folder).status_code == 409
    with TestClient(create_app(folder, 'test-token', db), headers=AUTH) as client:
        interrupted = client.get(f'/api/v2/scans/{sid}').json()
        assert interrupted['status'] == 'failed' and interrupted['error']['code'] == 'SCAN_INTERRUPTED'


def test_exclusive_database_lock(tmp_path):
    db = tmp_path / 'db.sqlite3'
    with database_owner(db):
        with pytest.raises(RuntimeError, match='Another GIRA'):
            with database_owner(db):
                pass


def test_cache_changes_with_schema_inputs():
    config = ExtractionConfig()
    key = cache_identity('repo', 'a'*40, config, {'python': '3.14'}, {'shallow': False})
    assert key != cache_identity('repo', 'a'*40, config, {'python': '3.15'}, {'shallow': False})
    assert key != cache_identity('repo', 'a'*40, config, {'python': '3.14'}, {'shallow': True})


def test_non_git_and_empty_api(tmp_path):
    folder = tmp_path / 'empty'
    folder.mkdir()
    db = tmp_path / 'data.sqlite3'
    with TestClient(create_app(folder, 'test-token', db), headers=AUTH) as client:
        assert client.get('/api/v2/repository').json()['error']['code'] == 'WORKSPACE_NOT_GIT'
    subprocess.run(['git', '-C', str(folder), 'init'], check=True, capture_output=True)
    with TestClient(create_app(folder, 'test-token', db), headers=AUTH) as client:
        assert client.get('/api/v2/repository').json()['error']['code'] == 'REVISION_INVALID'
