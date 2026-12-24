"""Leaked secrets (secret-patterns-v1): provider keys, private keys, .env files; the value is never returned."""
import json
import os
import subprocess

from fastapi.testclient import TestClient

from backend import extraction
from backend.secret_scan import POLICY, masked, scan_text, secret_scan
from backend.sprint2_api import create_app, repository_identity

OPENAI = 'sk-proj-' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'
GITHUB = 'ghp_' + 'Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2Ji1Hg0FeDcBa98'
AWS = 'AKIA' + '4XQZ7RTY2PLMNB3K'
DB_PASSWORD = 'S3cr3tPw0rd'


def kinds(path, text):
    return [(i['kind'], i['line']) for i in scan_text(path, text)]


def test_provider_keys_and_private_keys_are_found_without_their_values():
    text = f'OPENAI_API_KEY = "{OPENAI}"\nGH = "{GITHUB}"\naws = "{AWS}"\n-----BEGIN RSA PRIVATE KEY-----\n'
    items = scan_text('app/settings.py', text)
    assert [(i['kind'], i['line'], i['severity']) for i in items] == [
        ('OPENAI_API_KEY', 1, 'high'), ('GITHUB_TOKEN', 2, 'high'), ('AWS_ACCESS_KEY_ID', 3, 'high'), ('PRIVATE_KEY', 4, 'high')]
    dumped = json.dumps(items)
    assert OPENAI not in dumped and GITHUB not in dumped and AWS not in dumped
    assert items[0]['hint'] == 'sk-p…(44 chars)' and items[3]['hint'] == 'key block'


def test_generic_assignments_need_a_random_looking_value():
    assert kinds('a.py', 'api_key = "Zq8vT3pLm9XcR2wYb7Nk"\n') == [('HARDCODED_SECRET', 1)]
    assert kinds('a.js', 'const clientSecret: "Zq8vT3pLm9XcR2wYb7Nk"\n') == [('HARDCODED_SECRET', 1)]
    for safe in ('api_key = "your-api-key-here"\n', 'password = os.environ["PASSWORD"]\n', 'token = "${TOKEN}"\n',
                 'password = "aaaaaaaaaaaa"\n', 'secret = "changeme123"\n', 'api_key = ""\n', 'token = "demo-session-token"\n',
                 'secret = "local_dev_secret_value"\n', 'key = "AKIAIOSFODNN7EXAMPLE"\n',
                 f'api_key = "Zq8vT3pLm9XcR2wYb7Nk"  # pragma: allowlist secret\n', f'x = "{OPENAI}"  # gira: ignore-secret\n'):
        assert kinds('a.py', safe) == [], safe
    assert masked('Zq8vT3pLm9XcR2wYb7Nk') == '…(20 chars)'  # a generic secret shows no characters at all


def test_committed_env_files_and_database_urls():
    env = f'DATABASE_URL=postgres://admin:{DB_PASSWORD}@db:5432/app\nSECRET_KEY=Zq8vT3pLm9XcR2wYb7Nk\nDEBUG=true\nTOKEN=\n'
    assert kinds('.env', env) == [('DATABASE_URL_PASSWORD', 1), ('ENV_FILE_SECRET', 2)]
    assert kinds('config/.env.example', 'SECRET_KEY=Zq8vT3pLm9XcR2wYb7Nk\n') == []  # templates are expected in Git
    assert kinds('a.py', 'url = "postgresql://user:${DB_PASSWORD}@host/db"\n') == []
    assert DB_PASSWORD not in json.dumps(scan_text('.env', env))


def test_whole_commit_summary_skips_binary_lock_and_large_files():
    files = [('.env', 30, b'API_TOKEN=Zq8vT3pLm9XcR2wYb7Nk\n'), ('tests/test_a.py', 60, f't = "{GITHUB}"\n'.encode()),
             ('logo.png', 10, b'\x89PNG\0'), ('data.bin', 10, b'abc\0def'), ('package-lock.json', 10, b'{}'),
             ('big.txt', 10 ** 7, None), ('gone.py', 5, None), ('src/app.py', 40, f'k = "{OPENAI}"\n'.encode())]
    out = secret_scan(files)
    assert out['policy'] == POLICY and out['files_scanned'] == 3 and out['env_files'] == ['.env']
    assert [(i['path'], i['test_file']) for i in out['items']] == [('.env', False), ('src/app.py', False), ('tests/test_a.py', True)]
    assert out['summary'] == {'high': 3, 'medium': 0} and out['total'] == 3
    assert {s['path']: s['reason'] for s in out['skipped_files']} == {
        'package-lock.json': 'LOCK_OR_GENERATED', 'big.txt': 'TOO_LARGE', 'gone.py': 'SOURCE_UNAVAILABLE'}


def test_security_route_reads_every_file_of_the_commit(tmp_path, monkeypatch):
    repo = tmp_path / 'repo'
    repo.mkdir()
    original = extraction._git_env
    monkeypatch.setattr(extraction, '_git_env', lambda: dict(original(), GIT_CONFIG_COUNT='1',
                        GIT_CONFIG_KEY_0='safe.directory', GIT_CONFIG_VALUE_0=str(repo.resolve())))

    def git(*args):
        subprocess.check_output(['git', '-C', str(repo), *args], env=dict(os.environ))
    git('init', '-b', 'main')
    for key, value in (('core.autocrlf', 'false'), ('commit.gpgsign', 'false'), ('user.name', 'T'), ('user.email', 't@example.test')):
        git('config', '--local', key, value)
    (repo / 'pkg').mkdir()
    (repo / 'pkg' / 'app.py').write_text('import subprocess\n\ndef run(c):\n    subprocess.call(c, shell=True)\n', encoding='utf-8')
    (repo / '.env').write_text(f'OPENAI_API_KEY={OPENAI}\n', encoding='utf-8')
    (repo / 'deploy.yml').write_text(f'token: "{GITHUB}"\n', encoding='utf-8')
    git('add', '.')
    git('commit', '-m', 'initial')
    with TestClient(create_app(repo, 't', tmp_path / 'db.sqlite3', github=False), headers={'Authorization': 'Bearer t'}) as client:
        accepted = client.post('/api/v1/scans', json={'repository_id': str(repository_identity(repo)), 'revision': 'HEAD',
                               'model_id': 'git-metrics-only', 'configuration_id': 'python-sprint2-v2'})
        url = accepted.json()['status_url']
        assert client.get(url).json()['status'] == 'completed'
        data = client.get(url + '/security').json()
    assert data['error'] is None and {i['rule_id'] for i in data['items']} == {'B602', 'B404'}
    secrets = data['secrets']
    assert secrets['policy'] == POLICY and secrets['files_scanned'] == 3 and secrets['env_files'] == ['.env']
    assert sorted((i['path'], i['kind']) for i in secrets['items']) == [('.env', 'OPENAI_API_KEY'), ('deploy.yml', 'GITHUB_TOKEN')]
    assert OPENAI not in json.dumps(data) and GITHUB not in json.dumps(data)


def test_long_hex_and_word_lines_are_scanned_quickly():
    import time
    from backend import secret_scan as module
    lines = ["0123456789abcdef" * 249, "token_" * 660, "secret" * 660]
    started = time.perf_counter()
    module.scan_text("data.py", "\n".join(lines * 20))
    assert time.perf_counter() - started < 3  # was over a second per line
    key = "aB3" + "dE5fG7hJ9kL1"
    for name in ("api_key", "my.client-secret", "X" * 300 + "_token"):
        assert len(module.scan_text("data.py", f'({name} = "{key}")')) == 1
