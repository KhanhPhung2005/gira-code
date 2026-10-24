from uuid import UUID

import pytest
from pydantic import ValidationError

from backend.api_contracts import (
    ApiErrorBody,
    ApiErrorResponse,
    ScanAccepted,
    ScanFailure,
    ScanReused,
    ScanRequest,
    ScanStatus,
)


VALID = {
    "repository_id": "5f1c2b1a-7c3e-4a5b-9d10-0a1b2c3d4e5f",
    "revision": "HEAD",
    "model_id": "model-demo",
    "configuration_id": "python-mvp-v1",
    "reuse_completed": False,
}


def test_valid_scan_request():
    request = ScanRequest.model_validate(VALID)
    assert request.revision == "HEAD"
    assert request.reuse_completed is False


@pytest.mark.parametrize("changes", [
    {"unexpected": 1},
    {"reuse_completed": "false"},
    {"revision": ""},
    {"revision": "--upload-pack=evil"},
    {"revision": "-x"},
    {"revision": "two words"},
    {"revision": "a..b"},
    {"revision": "line\nbreak"},
    {"repository_id": "repo-demo"},
])
def test_invalid_scan_request(changes):
    with pytest.raises(ValidationError):
        ScanRequest.model_validate({**VALID, **changes})


def test_reuse_completed_defaults_to_true():
    data = {key: value for key, value in VALID.items() if key != "reuse_completed"}
    assert ScanRequest.model_validate(data).reuse_completed is True


def test_contracts_accept_json_decoded_values():
    # uuid and datetime arrive as strings after json.loads; strict mode used to reject them
    accepted = ScanAccepted.model_validate({
        "scan_id": "d3a29b0f-2ea6-4c38-a497-30c87e441e64",
        "status": "accepted",
        "reused": False,
        "full_commit_hash": "24d0dac9862718b7024ea27a9b886069c7b00dd8",
        "status_url": "/api/v1/scans/d3a29b0f-2ea6-4c38-a497-30c87e441e64",
    })
    assert isinstance(accepted.scan_id, UUID)


def test_reused_scan_is_completed_and_has_result_url():
    scan_id = UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64")
    common = dict(
        scan_id=scan_id,
        full_commit_hash="24d0dac9862718b7024ea27a9b886069c7b00dd8",
        status_url=f"/api/v1/scans/{scan_id}",
    )
    reused = ScanAccepted(
        **common, status="completed", reused=True, result_url=f"/api/v1/scans/{scan_id}/result"
    )
    assert reused.model_dump(mode="json")["reused"] is True
    with pytest.raises(ValidationError):
        ScanAccepted(**common, status="completed", reused=True)  # missing result_url
    with pytest.raises(ValidationError):
        ScanAccepted(**common, status="accepted", reused=True, result_url="/x")


def test_scan_accepted_supports_sha256_object_ids():
    ScanAccepted(
        scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
        status="accepted",
        reused=False,
        full_commit_hash="a" * 64,
        status_url="/api/v1/scans/example",
    )


def test_scan_accepted_serializes_to_json():
    scan_id = UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64")
    response = ScanAccepted(
        scan_id=scan_id,
        status="accepted",
        reused=False,
        full_commit_hash="24d0dac9862718b7024ea27a9b886069c7b00dd8",
        status_url=f"/api/v1/scans/{scan_id}",
    )

    payload = response.model_dump(mode="json")
    assert payload["scan_id"] == str(scan_id)
    assert payload["status"] == "accepted"
    assert payload["reused"] is False
    assert payload["full_commit_hash"] == "24d0dac9862718b7024ea27a9b886069c7b00dd8"


def test_scan_accepted_rejects_unpinned_hash():
    with pytest.raises(ValidationError):
        ScanAccepted(
            scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
            status="accepted",
            reused=False,
            full_commit_hash="HEAD",
            status_url="/api/v1/scans/example",
        )


def test_scan_reused_serializes_to_json():
    scan_id = UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64")
    response = ScanReused(
        scan_id=scan_id,
        status="completed",
        reused=True,
        full_commit_hash="24d0dac9862718b7024ea27a9b886069c7b00dd8",
        status_url=f"/api/v1/scans/{scan_id}",
        result_url=f"/api/v1/scans/{scan_id}/result",
    )

    payload = response.model_dump(mode="json")
    assert payload["status"] == "completed"
    assert payload["reused"] is True
    assert payload["result_url"] == f"/api/v1/scans/{scan_id}/result"

def test_scan_reused_rejects_false_reused():
    with pytest.raises(ValidationError):
        ScanReused(
            scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
            status="completed",
            reused=False,
            full_commit_hash="24d0dac9862718b7024ea27a9b886069c7b00dd8",
            result_url="/api/v1/scans/example/result",
        )

def test_scan_status_running():
    scan_id = UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64")
    response = ScanStatus(
        scan_id=scan_id,
        status="running",
        phase="analyzing",
        processed_files=32,
        total_files=80,
    )

    payload = response.model_dump(mode="json")
    assert payload["scan_id"] == str(scan_id)
    assert payload["status"] == "running"
    assert payload["processed_files"] == 32
    assert payload["progress_percent"] is None


def test_scan_status_failed_has_error():
    response = ScanStatus(
        scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
        status="failed",
        processed_files=12,
        error=ScanFailure(
            code="WORKER_FAILED",
            message="The scan could not be completed.",
            retryable=False,
        ),
    )

    payload = response.model_dump(mode="json")
    assert payload["status"] == "failed"
    assert payload["error"]["code"] == "WORKER_FAILED"


def test_scan_status_failed_requires_error():
    with pytest.raises(ValidationError):
        ScanStatus(
            scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
            status="failed",
            processed_files=0,
        )


def test_scan_status_timed_out_has_error():
    response = ScanStatus(
        scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
        status="timed_out",
        processed_files=12,
        error=ScanFailure(
            code="SCAN_TIMEOUT",
            message="The scan exceeded its time limit.",
            retryable=False,
        ),
    )

    payload = response.model_dump(mode="json")
    assert payload["status"] == "timed_out"
    assert payload["error"]["code"] == "SCAN_TIMEOUT"

def test_scan_status_running_rejects_error():
    with pytest.raises(ValidationError):
        ScanStatus(
            scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
            status="running",
            processed_files=1,
            error=ScanFailure(
                code="WORKER_FAILED",
                message="The scan could not be completed.",
                retryable=False,
            ),
        )

def test_scan_status_rejects_unknown_state():
    with pytest.raises(ValidationError):
        ScanStatus(
            scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
            status="queued",
            processed_files=0,
        )


def test_api_error_serializes_to_json():
    request_id = UUID("79fe197c-9955-4429-a706-b81330d29a07")
    response = ApiErrorResponse(
        error=ApiErrorBody(
            code="MODEL_SCHEMA_MISMATCH",
            message="The selected model is incompatible with the feature schema.",
            request_id=request_id,
            retryable=False,
            details={"expected_schema": "file-v1", "actual_schema": "file-v2"},
        )
    )

    payload = response.model_dump(mode="json")
    assert payload["error"]["code"] == "MODEL_SCHEMA_MISMATCH"
    assert payload["error"]["request_id"] == str(request_id)
    assert payload["error"]["retryable"] is False
    assert payload["error"]["details"]["expected_schema"] == "file-v1"


def test_api_error_rejects_text_retryable():
    with pytest.raises(ValidationError):
        ApiErrorBody(
            code="RESULT_NOT_READY",
            message="The scan is not completed.",
            request_id=UUID("79fe197c-9955-4429-a706-b81330d29a07"),
            retryable="false",
        )


def test_failed_scan_status_requires_an_error():
    scan_id = UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64")
    with pytest.raises(ValidationError):
        ScanStatus(scan_id=scan_id, status="failed", processed_files=3)
    failed = ScanStatus(
        scan_id=scan_id,
        status="timed_out",
        processed_files=3,
        error=ApiErrorBody(
            code="SCAN_TIMEOUT", message="The scan exceeded its time limit.",
            request_id=None, retryable=True,
        ),
    )
    assert failed.model_dump(mode="json")["error"]["code"] == "SCAN_TIMEOUT"
    with pytest.raises(ValidationError):  # a running scan must not carry an error
        ScanStatus(scan_id=scan_id, status="running", processed_files=0, error=failed.error)


def test_scan_status_accepts_fractional_progress_and_structured_warnings():
    status = ScanStatus(
        scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
        status="running",
        processed_files=1,
        progress_percent=12.5,
        warnings=[{
            "code": "HISTORY_INCOMPLETE",
            "severity": "warning",
            "scope": "report",
            "message": "Shallow clone: history-based features are lower bounds.",
        }],
    )
    assert status.warnings[0].code == "HISTORY_INCOMPLETE"
    with pytest.raises(ValidationError):  # free-text warning strings are no longer accepted
        ScanStatus(
            scan_id=UUID("d3a29b0f-2ea6-4c38-a497-30c87e441e64"),
            status="running", processed_files=0, warnings=["some text"],
        )


def test_api_error_allows_null_request_id_and_non_string_details():
    body = ApiErrorBody(
        code="AUTH_REQUIRED", message="Authentication is required.",
        request_id=None, retryable=False, details={"limit": 200, "fields": ["revision"]},
    )
    payload = body.model_dump(mode="json")
    assert payload["request_id"] is None
    assert payload["details"]["limit"] == 200
