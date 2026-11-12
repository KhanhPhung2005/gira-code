import shutil
from pathlib import Path
import subprocess
import pytest
from fastapi.testclient import TestClient
from backend.github_import import canonical_url
from backend.sprint2_api import create_app

@pytest.mark.parametrize("value",["http://github.com/a/b","https://evil.com/a/b","https://github.com/a/b/tree/main","https://github.com/a/..","https://user@github.com/a/b"])
def test_invalid_url(value):
    with pytest.raises(ValueError):
        canonical_url(value)

def test_remote_scan(tmp_path,monkeypatch):
    repo=tmp_path/"fixture"
    repo.mkdir()
    (repo/"sample.py").write_text("def hello():\n    return 1\n")
    for args in [["init"],["config","user.name","Test"],["config","user.email","test@example.test"],["add","sample.py"],["commit","-m","initial"]]:
        subprocess.run(["git","-C",str(repo),*args],check=True,capture_output=True)
    def clone(url,target):
        assert url=="https://github.com/pallets/jinja.git"
        shutil.copytree(repo,target)
    monkeypatch.setattr("backend.github_import.clone_public",clone)
    headers={"Authorization":"Bearer test-token"}
    with TestClient(create_app(repo,"test-token",tmp_path/"bound.sqlite3")) as client:
        assert client.post("/api/v1/github/repositories",json={"url":"https://github.com/pallets/jinja"}).status_code==401
        imported=client.post("/api/v1/github/repositories",headers=headers,json={"url":"https://github.com/pallets/jinja"})
        assert imported.status_code==200,imported.text
        prefix="/github/"+imported.json()["session_id"]+"/api/v1"
        info=client.get(prefix+"/repository",headers=headers).json()
        assert client.get(prefix+"/health",headers=headers).json()["api_version"]=="v1"
        accepted=client.post(prefix+"/scans",headers=headers,json={"repository_id":info["repository_id"],"revision":"HEAD","model_id":"git-metrics-only","configuration_id":"python-sprint2-v2","reuse_completed":True})
        assert accepted.status_code==202,accepted.text
        route=prefix+"/scans/"+accepted.json()["scan_id"]
        assert client.get(route,headers=headers).json()["status"]=="completed"
        result=client.get(route+"/result",headers=headers)
        assert result.status_code==200,result.text
        assert result.json()["result_schema_version"]=="git-report-s2-v3"
        funcs=client.get(route+"/functions",headers=headers)
        assert funcs.status_code==200,funcs.text
        assert funcs.json()["items"][0]["qualified_name"]=="hello"
