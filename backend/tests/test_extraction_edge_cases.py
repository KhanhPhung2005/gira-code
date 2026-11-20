"""S5-02 / PB-G01: extended Git/Python fixtures and repeatability checks.

Each test builds a tiny repository whose expected metrics can be computed by hand.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess

import pytest

from backend.extraction import ExtractionError, extract
from backend.sprint2_contracts import ExtractionConfig
from backend.static_python import analyze_source


def _git(folder, *args, date=None):
    env = dict(os.environ)
    if date:
        env.update(GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)
    return subprocess.check_output(['git', '-C', str(folder), *args], env=env).decode('utf-8').strip()


@pytest.fixture
def repo(tmp_path):
    folder = tmp_path / 'repo'
    folder.mkdir()
    _git(folder, 'init', '-b', 'main')
    for key, value in (('user.name', 'Fixture'), ('user.email', 'a@example.test'),
                       ('core.autocrlf', 'false'), ('commit.gpgsign', 'false'), ('core.symlinks', 'true')):
        _git(folder, 'config', key, value)

    def commit(date, files=None, message='fixture'):
        for path, body in (files or {}).items():
            target = folder / path
            target.parent.mkdir(parents=True, exist_ok=True)
            if isinstance(body, bytes):
                target.write_bytes(body)
            else:
                target.write_text(body, encoding='utf-8', newline='\n')
        _git(folder, 'add', '-A')
        _git(folder, 'commit', '--allow-empty', '-m', message, date=date)
        return _git(folder, 'rev-parse', 'HEAD')

    return folder, commit


def by_path(result):
    return {f.path: f for f in result.files}


def codes(result, path=None):
    return {w.code for w in result.warnings if path is None or w.file_path == path}


def test_unicode_and_space_paths_are_tracked_with_history(repo):
    folder, commit = repo
    path = 'gói xử lý/tệp có dấu cách.py'
    commit('2026-01-01T00:00:00Z', {path: 'a = 1\n'})
    commit('2026-01-03T00:00:00Z', {path: 'a = 1\nb = 2\n'})
    file = by_path(extract(folder))[path]
    assert (file.added_lines, file.deleted_lines, file.touching_commits) == (2, 0, 2)
    assert file.file_age_days == 2 and file.missing_flags == {'max_complexity': 'NO_FUNCTIONS'}


def test_uppercase_extension_and_non_python_files_are_out_of_scope(repo):
    folder, commit = repo
    commit('2026-01-01T00:00:00Z', {'keep.py': 'x = 1\n', 'LEGACY.PY': 'x = 1\n', 'notes.md': '# hi\n',
                                    'tool.pyi': 'x: int\n'})
    assert set(by_path(extract(folder))) == {'keep.py'}


@pytest.mark.skipif(os.name == 'nt', reason='symlink creation needs privileges on Windows')
def test_symlinked_python_source_is_not_analyzed(repo):
    folder, commit = repo
    commit('2026-01-01T00:00:00Z', {'real.py': 'x = 1\n'})
    os.symlink('real.py', folder / 'alias.py')
    commit('2026-01-02T00:00:00Z')
    result = extract(folder)
    assert set(by_path(result)) == {'real.py'}
    assert 'NON_REGULAR_SOURCE' in codes(result, 'alias.py')


@pytest.mark.skipif(os.name == 'nt', reason='symlink creation needs privileges on Windows')
def test_symlink_replaced_by_regular_file_marks_history_unavailable(repo):
    folder, commit = repo
    commit('2026-01-01T00:00:00Z', {'real.py': 'x = 1\n'})
    os.symlink('real.py', folder / 'mod.py')
    commit('2026-01-02T00:00:00Z')
    (folder / 'mod.py').unlink()
    commit('2026-01-03T00:00:00Z', {'mod.py': 'y = 2\n'})
    file = by_path(extract(folder))['mod.py']
    assert file.churn is None and file.missing_flags['churn'] == 'HISTORY_TYPE_CHANGE'
    assert file.loc == 1  # static metrics still come from the pinned blob


def test_excluded_directories_are_reported_and_matched_per_segment(repo):
    folder, commit = repo
    commit('2026-01-01T00:00:00Z', {'src/app.py': 'x = 1\n', 'src/build/gen.py': 'x = 1\n',
                                    'Node_Modules/pkg.py': 'x = 1\n', 'builder/real.py': 'x = 1\n'})
    result = extract(folder)
    assert set(by_path(result)) == {'src/app.py', 'builder/real.py'}
    assert 'EXCLUDED_PATH' in codes(result, 'src/build/gen.py')
    assert 'EXCLUDED_PATH' in codes(result, 'Node_Modules/pkg.py')


def test_rename_on_side_branch_keeps_mainline_lineage_through_merge(repo):
    folder, commit = repo
    commit('2026-01-01T00:00:00Z', {'old.py': ''.join(f'line_{i} = {i}\n' for i in range(10))})
    _git(folder, 'checkout', '-q', '-b', 'feature')
    _git(folder, 'mv', 'old.py', 'new.py')
    commit('2026-01-02T00:00:00Z', {'new.py': ''.join(f'line_{i} = {i}\n' for i in range(11))})
    _git(folder, 'checkout', '-q', 'main')
    commit('2026-01-03T00:00:00Z', {'other.py': 'z = 0\n'})
    _git(folder, 'merge', '-q', '--no-ff', '-m', 'merge feature', 'feature', date='2026-01-05T00:00:00Z')
    result = extract(folder)
    file = by_path(result)['new.py']
    # First-parent policy: the merge contributes one renamed delta (+1); creation adds 10.
    assert (file.added_lines, file.deleted_lines, file.touching_commits) == (11, 0, 2)
    assert file.file_age_days == 4 and file.recency_days == 0
    assert [c.status[:1] for c in file.changes] == ['R', 'A']
    assert file.changes[0].previous_path == 'old.py'
    assert len(result.commits) == 4 and sum(c.on_first_parent for c in result.commits) == 3


def test_mode_only_change_counts_as_touch_without_line_churn(repo):
    folder, commit = repo
    commit('2026-01-01T00:00:00Z', {'run.py': 'x = 1\n'})
    _git(folder, 'update-index', '--chmod=+x', 'run.py')
    _git(folder, 'commit', '-m', 'chmod', date='2026-01-02T00:00:00Z')
    file = by_path(extract(folder))['run.py']
    assert (file.added_lines, file.deleted_lines, file.touching_commits) == (1, 0, 2)


def test_bom_and_crlf_blob_static_metrics():
    source = '\ufeffdef f(x):\r\n    # c\r\n    if x:\r\n        return 1\r\n    return 0\r\n'.encode('utf-8')
    result = analyze_source(source, 'bom.py', 'a' * 40)
    assert result['status'] == 'completed' and result['loc'] == 5 and result['executable_loc'] == 4
    assert result['functions'][0]['raw_complexity'] == 2


def test_complexity_counts_match_and_boolean_operators():
    source = b'''def route(cmd, a, b, c):
    match cmd:
        case "x" if a:
            return 1
        case "y":
            return 2
        case _:
            pass
    while a or b or c:
        a = None
    try:
        pass
    except ValueError:
        pass
    return 0
'''
    result = analyze_source(source, 'm.py', 'a' * 40)
    # 1 + case x (1) + guard (1) + case y (1) + while (1) + or-chain (2) + except (1)
    assert result['functions'][0]['raw_complexity'] == 8


def test_file_limit_is_enforced(repo):
    folder, commit = repo
    commit('2026-01-01T00:00:00Z', {f'm{i}.py': 'x = 1\n' for i in range(3)})
    with pytest.raises(ExtractionError) as exc:
        extract(folder, config=ExtractionConfig(max_files=2))
    assert exc.value.code == 'FILE_LIMIT'


def _stable(result):
    data = result.model_dump(mode='json')
    data.pop('runtime')
    return json.dumps(data, sort_keys=True)


def test_repeatable_across_runs_clone_paths_and_checkout_state(repo, tmp_path):
    folder, commit = repo
    commit('2026-01-01T00:00:00Z', {'pkg/a.py': 'def f(x):\n    return x\n', 'b.py': 'y = 1\n'})
    _git(folder, 'config', 'user.email', 'b@example.test')
    _git(folder, 'mv', 'b.py', 'pkg/b.py')
    sha = commit('2026-01-04T00:00:00Z', {'pkg/a.py': 'def f(x):\n    if x:\n        return 1\n    return x\n'})
    first = _stable(extract(folder, sha))
    assert first == _stable(extract(folder, sha))

    clone = tmp_path / 'elsewhere' / 'clone copy'
    clone.parent.mkdir()
    subprocess.check_call(['git', 'clone', '-q', '--no-local', str(folder), str(clone)])
    _git(clone, 'config', 'core.autocrlf', 'true')
    for path in ('pkg/a.py', 'pkg/b.py'):  # dirty, CRLF working tree must not leak into results
        (clone / path).write_bytes(b'garbage = 1\r\n' * 50)
    assert _stable(extract(clone, sha)) == first

    checked_out_old = tmp_path / 'detached'
    shutil.copytree(folder, checked_out_old)
    _git(checked_out_old, 'checkout', '-q', '--detach', 'HEAD~1')
    assert _stable(extract(checked_out_old, sha)) == first


def test_default_online_policy_matches_training_and_survives_one_skewed_commit(repo):
    from backend.sprint2_contracts import SCOPED_CLOCK_POLICY
    assert ExtractionConfig().history_policy == SCOPED_CLOCK_POLICY
    saved = (Path(__file__).parents[1] / 'sprint2_config.json').read_text(encoding='utf-8')
    assert ExtractionConfig.model_validate_json(saved) == ExtractionConfig()
    folder, commit = repo
    commit('2026-01-10T00:00:00Z', {'stable.py': 'a = 1\n', 'skewed.py': 'b = 1\n'})
    commit('2026-01-05T00:00:00Z', {'skewed.py': 'b = 2\n'})  # committer clock went backwards
    commit('2026-01-12T00:00:00Z', {'stable.py': 'a = 2\n'})
    files = by_path(extract(folder))
    assert files['stable.py'].churn == 3 and files['stable.py'].missing_flags == {'max_complexity': 'NO_FUNCTIONS'}
    assert files['skewed.py'].churn == 3  # counts survive; only its time features are withheld
    assert files['skewed.py'].missing_flags['recency_days'] == 'NON_MONOTONIC_FILE_HISTORY'
