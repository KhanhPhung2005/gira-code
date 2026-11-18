"""contributor_count credits the people who wrote a file's changes, not only who merged them."""
import os
from pathlib import Path
import subprocess

import pytest

from backend.extraction import extract


@pytest.fixture
def repo(tmp_path):
    folder = tmp_path / 'repo'
    folder.mkdir()
    counter = iter(range(1, 1000))

    def git(*args, who='lead'):
        n = next(counter)
        date = f'2025-01-01T00:{n // 60:02d}:{n % 60:02d}Z'
        env = dict(os.environ, GIT_AUTHOR_NAME=who, GIT_AUTHOR_EMAIL=f'{who}@example.test',
                   GIT_COMMITTER_NAME=who, GIT_COMMITTER_EMAIL=f'{who}@example.test',
                   GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)
        return subprocess.check_output(['git', '-C', str(folder), *args], env=env).decode().strip()

    git('init', '-q', '-b', 'main')
    git('config', 'core.autocrlf', 'false')
    git('config', 'commit.gpgsign', 'false')

    def write(path, text):
        (folder / path).write_text(text, encoding='utf-8', newline='\n')

    def commit(who, files, message='change'):
        for path, text in files.items():
            write(path, text)
        git('add', '-A')
        git('commit', '-q', '-m', message, who=who)

    def pull_request(who, branch, files, message='feature'):
        git('checkout', '-q', '-b', branch)
        commit(who, files, message)
        git('checkout', '-q', 'main')
        git('merge', '-q', '--no-ff', branch, '-m', f'Merge {branch}')

    commit('lead', {'a.py': 'x = 1\n', 'b.py': 'y = 1\n'}, 'init')
    return folder, git, commit, pull_request


def counts(folder):
    return {f.path: f.contributor_count for f in extract(Path(folder)).files}


def test_merged_pull_requests_credit_their_authors_not_the_merger(repo):
    folder, _, _, pull_request = repo
    for who in ('alice', 'bob', 'carol'):
        pull_request(who, f'f-{who}', {'a.py': (folder / 'a.py').read_text() + f'# {who}\n'})
    result = counts(folder)
    assert result['a.py'] == 4  # lead wrote the first version; alice, bob and carol each changed it
    assert result['b.py'] == 1  # no pull request touched b.py


def test_side_commits_that_did_not_touch_the_file_are_not_credited(repo):
    folder, git, commit, _ = repo
    git('checkout', '-q', '-b', 'mixed')
    commit('dave', {'b.py': 'y = 2\n'})
    commit('erin', {'a.py': 'x = 2\n'})
    git('checkout', '-q', 'main')
    git('merge', '-q', '--no-ff', 'mixed', '-m', 'Merge mixed')
    assert counts(folder) == {'a.py': 2, 'b.py': 2}  # lead + erin, lead + dave


def test_co_authored_by_trailers_count_as_contributors(repo):
    folder, _, commit, _ = repo
    commit('frank', {'a.py': 'x = 3\n'}, 'Squash merge\n\nCo-authored-by: Grace <Grace@Example.test>\n'
                                         'Co-authored-by: Heidi <heidi@example.test>')
    assert counts(folder)['a.py'] == 4  # lead, frank, grace (case-folded), heidi


def test_rename_on_a_side_branch_still_credits_its_author(repo):
    folder, git, commit, _ = repo
    git('checkout', '-q', '-b', 'rename')
    git('mv', 'a.py', 'renamed.py', who='ivan')
    git('commit', '-q', '-m', 'rename', who='ivan')
    commit('judy', {'renamed.py': 'x = 1\nz = 2\n'})
    git('checkout', '-q', 'main')
    git('merge', '-q', '--no-ff', 'rename', '-m', 'Merge rename')
    assert counts(folder)['renamed.py'] == 3  # lead (original a.py), ivan, judy


def test_a_change_made_only_in_the_merge_credits_the_merge_author(repo):
    folder, git, commit, _ = repo
    git('checkout', '-q', '-b', 'side')
    commit('kim', {'b.py': 'y = 3\n'})
    git('checkout', '-q', 'main')
    git('merge', '-q', '--no-ff', '--no-commit', 'side')
    (folder / 'a.py').write_text('x = 9\n', encoding='utf-8', newline='\n')
    git('add', 'a.py')
    git('commit', '-q', '-m', 'Merge side with a fix-up', who='leo')
    assert counts(folder) == {'a.py': 2, 'b.py': 2}  # a.py: lead + leo; b.py: lead + kim (not leo)
