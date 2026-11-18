from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from backend.api import create_app
from backend.sprint2_api import persistent_session_token

@pytest.mark.parametrize("token", ["", "mật-khẩu", "abc def", "abc\n", "\t", "\x7f"])
def test_invalid_server_token_fails_at_startup(token):
    with pytest.raises(ValueError, match="GIRA_SESSION_TOKEN"):
        create_app(Path("."), token)

@pytest.mark.parametrize(("header", "status"), [
    (b"Bearer valid-token", 200),
    (b"Bearer wrong-token", 401),
    (b"", 401),
    (b"Bearer \xff", 401),
    ("Bearer mật-khẩu".encode("utf8"), 401),
])
def test_auth_returns_structured_error_for_invalid_headers(header, status):
    with TestClient(create_app(Path("."), "valid-token")) as client:
        response = client.get("/api/v1/health", headers={b"authorization": header})
        assert response.status_code == status
        if status == 401:
            assert response.json()["error"]["code"] == "TOKEN_INVALID"


def test_session_token_persists_across_restarts(tmp_path, monkeypatch):
    monkeypatch.delenv('GIRA_SESSION_TOKEN', raising=False)
    monkeypatch.setenv('LOCALAPPDATA', str(tmp_path))
    repository = tmp_path / 'repository'
    repository.mkdir()
    first = persistent_session_token(repository)
    assert len(first) >= 32
    assert persistent_session_token(repository) == first
    other = tmp_path / 'other-repository'
    other.mkdir()
    assert persistent_session_token(other) != first


def test_explicit_session_token_takes_precedence(tmp_path, monkeypatch):
    monkeypatch.setenv('LOCALAPPDATA', str(tmp_path))
    monkeypatch.setenv('GIRA_SESSION_TOKEN', 'manual-token')
    assert persistent_session_token(tmp_path) == 'manual-token'
    assert not list(tmp_path.rglob('*.token'))
