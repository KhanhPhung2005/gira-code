from uuid import UUID

import pytest
from pydantic import ValidationError

from backend.api_contracts import ScanAccepted, ScanRequest


VALID = {
    "repository_id": "repo-demo",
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
])
def test_invalid_scan_request(changes):
    with pytest.raises(ValidationError):
        ScanRequest.model_validate({**VALID, **changes})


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
