"""Create a small deterministic Git repository for the Sprint 2 walkthrough."""
import argparse
import os
from pathlib import Path
import subprocess


def create_demo(directory: Path):
    directory = directory.resolve()
    if directory.exists():
        raise ValueError('Demo destination already exists. Choose a new empty path.')
    directory.mkdir(parents=True)

    def git(*args, date=None):
        env = dict(os.environ)
        if date:
            env.update(GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)
        return subprocess.check_output(['git', '-C', str(directory), *args], env=env, stderr=subprocess.STDOUT).decode().strip()

    git('init', '-b', 'main')
    git('config', '--local', 'core.autocrlf', 'false')
    git('config', '--local', 'commit.gpgsign', 'false')
    git('config', '--local', 'user.name', 'GIRA Demo A')
    git('config', '--local', 'user.email', 'a@example.test')
    (directory / 'old.py').write_text('x = 1\n', encoding='utf-8', newline='\n')
    git('add', '.')
    git('commit', '-m', 'create file', date='2026-01-01T00:00:00Z')
    git('config', '--local', 'user.email', 'b@example.test')
    (directory / 'old.py').write_text('x = 2\n', encoding='utf-8', newline='\n')
    git('add', '.')
    git('commit', '-m', 'edit file', date='2026-01-10T00:00:00Z')
    git('config', '--local', 'user.email', 'a@example.test')
    git('mv', 'old.py', 'sample.py')
    git('commit', '-m', 'rename file', date='2026-01-15T00:00:00Z')
    (directory / 'sample.py').write_text('x = 2\ndef f(flag):\n    if flag:\n        return 1\n    return 0\n', encoding='utf-8', newline='\n')
    git('add', '.')
    git('commit', '-m', 'add function', date='2026-01-20T00:00:00Z')
    return git('rev-parse', 'HEAD')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', type=Path, required=True)
    args = parser.parse_args()
    try:
        sha = create_demo(args.directory)
    except (ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(2, f'{exc}\n')
    print(f'Demo repository: {args.directory.resolve()}\nCommit: {sha}')


if __name__ == '__main__':
    main()
