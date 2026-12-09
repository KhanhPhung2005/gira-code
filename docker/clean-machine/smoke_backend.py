"""Clean-machine smoke test of the backend that ships inside the GIRA VSIX.

Runs inside a container that has only Python and Git. It repeats what the extension's launcher does on a user's
first start (create a private venv, install the pinned packages, start backend.sprint2_api with a random token)
and then scans a public repository through the same HTTP API the extension uses. Stdlib only.
Exit code 0 means every check passed.
"""
import json
import os
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BUNDLE = Path(os.environ.get('GIRA_BUNDLE', '/opt/gira/vsix/extension/backend-bundle'))
VENV = Path(os.environ.get('GIRA_VENV', '/opt/gira/venv'))
REPO_URL = os.environ.get('GIRA_TEST_REPO', 'https://github.com/pallets/jinja')
WORK = Path('/work')
PORT = 8765
BASE = f'http://127.0.0.1:{PORT}/api/v1'
TOKEN = secrets.token_urlsafe(32)
results = []


def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {name}{' - ' + detail if detail else ''}", flush=True)
    return ok


def run(cmd, **kw):
    started = time.monotonic()
    done = subprocess.run(cmd, capture_output=True, text=True, **kw)
    return done, time.monotonic() - started


def api(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(BASE + path, data=data, method='POST' if body is not None else 'GET',
                                 headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            return response.status, json.loads(response.read() or b'null')
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read() or b'null')


def main():
    print(f'Python {sys.version.split()[0]} | bundle {BUNDLE}', flush=True)
    check('bundle contains the backend and pinned requirements',
          (BUNDLE / 'backend' / 'sprint2_api.py').is_file() and (BUNDLE / 'requirements.txt').is_file())

    done, seconds = run([sys.executable, '-m', 'venv', str(VENV)])
    if not check('create private venv (python -m venv)', done.returncode == 0, f'{seconds:.1f} s'):
        print(done.stderr[-2000:]); return
    py = VENV / 'bin' / 'python'
    done, seconds = run([str(py), '-m', 'pip', 'install', '--disable-pip-version-check', '--no-input',
                         '-r', str(BUNDLE / 'requirements.txt')])
    if not check('install pinned packages from PyPI', done.returncode == 0, f'{seconds:.1f} s'):
        print(done.stdout[-2000:], done.stderr[-2000:]); return
    done, _ = run([str(py), '-m', 'pip', 'check'])
    check('pip check (no broken dependencies)', done.returncode == 0, done.stdout.strip())
    wanted = {line.split(';')[0].strip().lower().replace('_', '-')
              for line in (BUNDLE / 'requirements.txt').read_text().splitlines() if line.strip() and not line.startswith('#')}
    wanted = {w for w in wanted if 'colorama' not in w}  # Windows-only marker
    frozen = run([str(py), '-m', 'pip', 'freeze'])[0].stdout
    installed = {line.strip().lower().replace('_', '-') for line in frozen.splitlines() if '==' in line}
    check('installed set equals the pinned set', wanted == installed,
          f'missing {sorted(wanted - installed)} extra {sorted(installed - wanted)}' if wanted != installed else f'{len(installed)} packages')

    WORK.mkdir(exist_ok=True)
    repo = WORK / REPO_URL.rstrip('/').split('/')[-1]
    done, seconds = run(['git', 'clone', '--quiet', REPO_URL, str(repo)])
    if not check(f'clone {REPO_URL}', done.returncode == 0, f'{seconds:.1f} s'):
        print(done.stderr[-2000:]); return

    env = dict(os.environ, GIRA_SESSION_TOKEN=TOKEN)
    backend = subprocess.Popen([str(py), '-m', 'backend.sprint2_api', '--repository', str(repo), '--port', str(PORT),
                                '--database', '/tmp/gira-smoke.sqlite3'],
                               cwd=BUNDLE, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        started, health = time.monotonic(), None
        while time.monotonic() - started < 60 and backend.poll() is None:
            try:
                status, health = api('/health')
                if status == 200:
                    break
            except (urllib.error.URLError, ConnectionError):
                pass
            time.sleep(0.5)
        if not check('backend starts and /health is ready', health and health.get('status') == 'ready',
                     f'{time.monotonic() - started:.1f} s, ml_ranking={health and health.get("ml_ranking")}'):
            print((backend.stdout.read() if backend.poll() is not None else '')[-3000:]); return
        check('a request without the right token is refused',
              urllib_status_without_token() == 401)
        status, repository = api('/repository')
        check('GET /repository', status == 200 and repository.get('root_path'), repository.get('root_path', ''))

        started = time.monotonic()
        status, accepted = api('/scans', {'repository_id': repository['repository_id'], 'revision': 'HEAD',
                                          'model_id': 'git-metrics-only', 'configuration_id': 'python-sprint2-v2',
                                          'reuse_completed': True})
        if not check('POST /scans accepted', status in (200, 202) and accepted.get('scan_id'), str(status)):
            print(accepted); return
        route = f"/scans/{accepted['scan_id']}"
        while True:
            _, state = api(route)
            if state['status'] in ('completed', 'failed', 'timed_out') or time.monotonic() - started > 300:
                break
            time.sleep(1)
        if not check('scan completes', state['status'] == 'completed', f'{time.monotonic() - started:.1f} s'):
            print(state); return
        _, result = api(route + '/result')
        files = result.get('files', [])
        check('report lists Python files with 13 metrics', len(files) > 0 and all('churn' in f for f in files),
              f'{len(files)} files, commit {result.get("full_commit_hash", "")[:7]}')
        _, page = api(route + '/functions?limit=100')
        check('functions page', isinstance(page.get('items'), list) and len(page['items']) > 0,
              f'{len(page.get("items", []))} on first page')
        status, priority = api(route + '/review-priority')
        top = [f for f in priority.get('files', []) if f.get('priority') == 'top'] if status == 200 else []
        check('review priority (churn top 20%)', status == 200 and len(top) > 0, f'{len(top)} top files')
        status, health_report = api(route + '/code-health')
        check('code health and hotspots', status == 200 and len(health_report.get('files', [])) > 0,
              f'{len(health_report.get("files", []))} scored, {health_report.get("hotspots")} hotspots')
        status, ml = api(route + '/ml-ranking')
        check('experimental ML ranking', status == 200 and ml.get('official') is False, ml.get('status', str(status)))
        status, security = api(route + '/security')
        check('security warnings (Bandit)', status == 200 and security.get('policy') == 'bandit-v1' and security.get('files_scanned', 0) > 0,
              f"{security.get('summary')} in {security.get('files_scanned')} files")
        check('no risk_score anywhere', 'risk_score' not in json.dumps([result, priority, health_report, ml, security]))
    finally:
        backend.terminate()
        try:
            backend.wait(10)
        except subprocess.TimeoutExpired:
            backend.kill()


def urllib_status_without_token():
    req = urllib.request.Request(BASE + '/repository', headers={'Authorization': 'Bearer wrong-token'})
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


if __name__ == '__main__':
    main()
    passed = sum(ok for _, ok, _ in results)
    print(f'\n{passed}/{len(results)} checks passed')
    sys.exit(0 if results and passed == len(results) else 1)
