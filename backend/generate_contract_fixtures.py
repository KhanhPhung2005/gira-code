"""Generate reviewable shared examples; never imported by the HTTP engine."""
import json
from pathlib import Path

ROOT = Path(__file__).parent / "fixtures" / "api-v1"
ROOT.mkdir(parents=True, exist_ok=True)
SID = "d3a29b0f-2ea6-4c38-a497-30c87e441e64"
SHA = "24d0dac9862718b7024ea27a9b886069c7b00dd8"
def save(name, value):
    (ROOT / f"{name}.json").write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")
request = dict(repository_id="5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f", revision="HEAD", model_id="git-metrics-only", configuration_id="python-mvp-v1", reuse_completed=False)
save("request", request)
save("health", dict(status="ready", api_version="v1", engine_mode="git-metrics-prototype"))
save("accepted", dict(scan_id=SID, status="accepted", reused=False, full_commit_hash=SHA, status_url=f"/api/v1/scans/{SID}", result_url=None))
save("reused", dict(scan_id=SID, status="completed", reused=True, full_commit_hash=SHA, status_url=f"/api/v1/scans/{SID}", result_url=f"/api/v1/scans/{SID}/result"))
for state in ("accepted", "running", "completed", "failed"):
    save(f"status-{state}", dict(scan_id=SID, status=state, phase=None if state == "accepted" else "collecting_git_metrics" if state != "completed" else "completed",
        progress_percent=100 if state == "completed" else None, processed_files=1 if state == "completed" else 0,
        total_files=1 if state == "completed" else None, started_at=None if state == "accepted" else "2026-10-23T03:00:00Z",
        deadline_at=None, warnings=[], error=dict(code="WORKER_FAILED", message="The scan could not be completed.", retryable=False, request_id=None, details={}) if state == "failed" else None))
result = dict(result_schema_version="git-report-s1-v1", feature_schema_version="file-git-v1-draft", scan_id=SID, repository_id="5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f", revision="HEAD", full_commit_hash=SHA,
    files=[dict(path="sample.py", added_lines=2, deleted_lines=0, churn=2, touching_commits=1, contributor_count=1, risk_score=None, functions=None)], warnings=[])
save("result-success", result)
save("result-empty", {**result, "files": []})
from backend.api import report_warning
save("warning-dirty", {**result, "warnings": [report_warning("DIRTY_WORKING_TREE").model_dump(mode="json")]})
for name, code, message in [
    ("error-validation", "VALIDATION_ERROR", "The request does not match the contract."),
    ("error-revision", "REVISION_INVALID", "The requested Git revision does not exist."),
    ("error-workspace", "WORKSPACE_NOT_GIT", "The workspace is not a Git repository."),
    ("error-token", "TOKEN_INVALID", "A valid session bearer token is required."),
    ("error-not-found", "SCAN_NOT_FOUND", "The scan ID does not exist in this session."),
    ("error-result", "RESULT_NOT_READY", "The scan has no completed result.")]:
    save(name, dict(error=dict(code=code, message=message, request_id="79fe197c-9955-4429-a706-b81330d29a07", retryable=False, details={})))
save("design-only-functions", dict(design_only=True, implemented=False, file="sample.py", functions=[dict(name="example", start_line=1, end_line=2, risk_score=None)], policy_status="pending"))
save("functions-not-run", dict(
    scan_id=SID,
    full_commit_hash=SHA,
    function_analysis_status="not_run",
    attempted_files=0,
    parsed_files=0,
    syntax_error_files=0,
    skipped_files=0,
    total_functions=0,
    items=[],
    next_cursor=None,
    warnings=[],
))

save("functions-empty", dict(
    scan_id=SID,
    full_commit_hash=SHA,
    function_analysis_status="completed",
    attempted_files=1,
    parsed_files=1,
    syntax_error_files=0,
    skipped_files=0,
    total_functions=0,
    items=[],
    next_cursor=None,
    warnings=[],
))


save("functions-partial", dict(
    scan_id=SID,
    full_commit_hash=SHA,
    function_analysis_status="partial",
    attempted_files=2,
    parsed_files=1,
    syntax_error_files=1,
    skipped_files=0,
    total_functions=0,
    items=[],
    next_cursor=None,
    warnings=[dict(
        code="FUNCTION_PARSE_ERROR",
        severity="warning",
        scope="file",
        message="One Python file could not be parsed.",
        file_path="broken.py",
        function_key=None,
        next_action=None,
    )],
))

save("functions-failed", dict(
    scan_id=SID,
    full_commit_hash=SHA,
    function_analysis_status="failed",
    attempted_files=1,
    parsed_files=0,
    syntax_error_files=1,
    skipped_files=0,
    total_functions=0,
    items=[],
    next_cursor=None,
    warnings=[dict(
        code="FUNCTION_ANALYSIS_FAILED",
        severity="error",
        scope="file",
        message="All attempted Python files failed to parse.",
        file_path="broken.py",
        function_key=None,
        next_action=None,
    )],
))


# Run as: python -m backend.generate_contract_fixtures (requires Pydantic).
from backend.api_contracts import (FileFeatures,FunctionEvidence,
    FunctionResult,
    FunctionPage, ScanRequest, ScanAccepted, ScanReused,
                                   ScanStatus, ScanResult, ApiErrorResponse, Health)
schema_root = Path(__file__).parent / "schemas"
schema_root.mkdir(exist_ok=True)
for model in (FileFeatures,  FunctionEvidence,
    FunctionResult,
    FunctionPage,ScanRequest, ScanAccepted, ScanReused, ScanStatus, ScanResult, ApiErrorResponse, Health):
    name = "file-git-v1-draft" if model is FileFeatures else model.__name__ + "-v1"
    (schema_root / (name + ".schema.json")).write_text(
        json.dumps(model.model_json_schema(), indent=2) + "\n", encoding="utf-8")
