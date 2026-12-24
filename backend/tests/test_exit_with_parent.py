"""CK-043: the backend stops when the process that started it (the VS Code extension host) goes away."""
import json
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path
from types import SimpleNamespace

from backend.sprint2_api import watch_parent

ROOT = Path(__file__).resolve().parents[2]


def test_eof_on_stdin_asks_the_server_to_stop():
    read_end, write_end = os.pipe()
    server = SimpleNamespace(should_exit=False)
    with os.fdopen(read_end, 'rb') as stream:
        thread = watch_parent(server, stream, grace_seconds=None)
        time.sleep(0.2)
        assert server.should_exit is False, 'must keep running while the parent holds the pipe'
        os.close(write_end)
        thread.join(5)
    assert server.should_exit is True


def test_a_busy_server_is_ended_after_the_grace_period():
    read_end, write_end = os.pipe()
    server = SimpleNamespace(should_exit=False)
    exited = threading.Event()
    with os.fdopen(read_end, 'rb') as stream:
        thread = watch_parent(server, stream, grace_seconds=0.1, hard_exit=lambda code: exited.set())
        os.close(write_end)
        thread.join(5)
    assert server.should_exit is True
    assert exited.is_set()


def test_a_broken_pipe_counts_as_eof(monkeypatch):
    def broken(fd, poll_seconds):
        raise OSError('broken pipe')
    monkeypatch.setattr('backend.sprint2_api._wait_for_eof', broken)
    server = SimpleNamespace(should_exit=False)
    watch_parent(server, SimpleNamespace(fileno=lambda: 0), grace_seconds=None).join(5)
    assert server.should_exit is True


def test_bytes_on_stdin_are_not_taken_for_eof():
    read_end, write_end = os.pipe()
    server = SimpleNamespace(should_exit=False)
    with os.fdopen(read_end, 'rb') as stream:
        thread = watch_parent(server, stream, grace_seconds=None, poll_seconds=0.05)
        os.write(write_end, b'x' * 5000)
        time.sleep(0.3)
        assert server.should_exit is False
        os.close(write_end)
        thread.join(5)
    assert server.should_exit is True


def _watching_child(code):
    # stdin is an open pipe nobody writes to, as under the VS Code extension.
    script = ('import sys, time; from types import SimpleNamespace; from backend.sprint2_api import watch_parent; '
              'watch_parent(SimpleNamespace(should_exit=False)); time.sleep(0.5); ' + code)
    child = subprocess.Popen([sys.executable, '-c', script], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, cwd=ROOT)
    try:
        child.wait(timeout=40)  # TimeoutExpired here means the process froze
        return child.returncode, child.stdout.read(), child.stderr.read()
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()
        for pipe in (child.stdin, child.stdout, child.stderr):
            pipe.close()


def test_numpy_loads_while_stdin_is_watched():
    code, out, err = _watching_child('import numpy; print("loaded", flush=True)')
    assert (code, out.strip()) == (0, b'loaded'), err


def test_a_failed_start_exits_without_crashing_the_interpreter():
    code, _, err = _watching_child('sys.exit(3)')
    assert code == 3, err
    assert b'Fatal Python error' not in err


def _free_port():
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        return probe.getsockname()[1]


def _git(repository, *args):
    subprocess.run(['git', '-C', str(repository), *args], check=True, capture_output=True)


def test_real_service_exits_when_its_stdin_closes(tmp_path):
    repository = tmp_path / 'repo'
    repository.mkdir()
    _git(repository, 'init', '-q')
    (repository / 'a.py').write_text('x = 1\n', encoding='utf-8')
    _git(repository, 'add', 'a.py')
    _git(repository, '-c', 'user.name=T', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'init')
    port, token = _free_port(), 'exit-with-parent-test'
    env = {**os.environ, 'GIRA_SESSION_TOKEN': token, 'LOCALAPPDATA': str(tmp_path / 'appdata'),
           'PYTHONPATH': str(ROOT), 'PYTHONUNBUFFERED': '1'}
    child = subprocess.Popen([sys.executable, '-m', 'backend.sprint2_api', '--repository', str(repository),
                              '--port', str(port), '--exit-with-parent'],
                             stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             cwd=tmp_path, env=env)
    try:
        request = urllib.request.Request(f'http://127.0.0.1:{port}/api/v1/health',
                                         headers={'Authorization': f'Bearer {token}'})
        deadline = time.monotonic() + 60
        while True:
            assert child.poll() is None, 'backend stopped while starting'
            try:
                with urllib.request.urlopen(request, timeout=2) as response:
                    assert json.load(response)['engine_mode'] == 'git-python-sprint2'
                    break
            except OSError:
                assert time.monotonic() < deadline, 'backend did not become ready'
                time.sleep(0.3)
        # A route that runs Git must answer too. On Windows a Git child that inherited the watched stdin pipe used to
        # hang while the watcher thread was blocked reading it, so /repository never answered (0.5.3).
        request = urllib.request.Request(f'http://127.0.0.1:{port}/api/v1/repository',
                                         headers={'Authorization': f'Bearer {token}'})
        with urllib.request.urlopen(request, timeout=15) as response:
            assert Path(json.load(response)['root_path']) == repository.resolve()
        child.stdin.close()  # what the OS does when the extension host dies
        assert child.wait(timeout=20) == 0
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()
