from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from backend.api import create_app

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
