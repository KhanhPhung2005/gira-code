import re
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StringConstraints,
    model_validator,
)

# Git object ids are SHA-1 (40 hex) or SHA-256 (64 hex) depending on the repository.
GitOid = Annotated[str, StringConstraints(pattern=r"^([0-9a-f]{40}|[0-9a-f]{64})$")]

# A plain ref name only: it must never look like a Git option or contain whitespace/control
# characters. The server still resolves it with `rev-parse --end-of-options`.
_REVISION = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/@^~{}\-]{0,199}$")


class Strict(BaseModel):
    # extra="forbid" rejects unknown fields. Deliberately NOT strict=True: strict mode makes
    # model_validate() reject JSON-decoded UUID/datetime strings.
    model_config = ConfigDict(extra="forbid")


class ReportWarning(Strict):
    """Structured warning (doc 05 `Warning`): a stable code, never a free-text-only string."""

    code: str = Field(min_length=1)
    severity: Literal["info", "warning", "error"]
    scope: Literal["report", "file", "function"]
    message: str = Field(max_length=500)
    file_path: str | None = None
    function_key: str | None = None
    next_action: str | None = Field(default=None, max_length=300)


class ApiErrorBody(Strict):
    code: str = Field(min_length=1)
    message: str = Field(min_length=1)
    # null when the failure happens before a valid X-Request-ID could be read
    request_id: UUID | None
    retryable: StrictBool
    details: dict[str, Any] = Field(default_factory=dict)


class ApiErrorResponse(Strict):
    error: ApiErrorBody


class ScanRequest(Strict):
    repository_id: UUID
    revision: str
    model_id: str = Field(min_length=1, max_length=100)
    configuration_id: str = Field(min_length=1, max_length=100)
    reuse_completed: StrictBool = True

    @model_validator(mode="after")
    def _revision_is_a_plain_ref(self) -> "ScanRequest":
        if not _REVISION.match(self.revision) or ".." in self.revision:
            raise ValueError("revision is not an acceptable ref name")
        return self


class ScanAccepted(Strict):
    """202 for a new scan, 200 when a completed scan is reused (reused=true)."""

    scan_id: UUID
    status: Literal["accepted", "completed"]
    reused: bool
    full_commit_hash: GitOid
    status_url: str = Field(min_length=1)
    result_url: str | None = None

    @model_validator(mode="after")
    def _reuse_rules(self) -> "ScanAccepted":
        if self.reused and (self.status != "completed" or not self.result_url):
            raise ValueError("a reused scan must be completed and carry result_url")
        if not self.reused and (self.status != "accepted" or self.result_url):
            raise ValueError("a new scan is accepted and has no result_url yet")
        return self


class ScanStatus(Strict):
    scan_id: UUID
    status: Literal["accepted", "running", "completed", "failed", "timed_out"]
    phase: str | None = None
    progress_percent: float | None = Field(default=None, ge=0, le=100)
    processed_files: int = Field(ge=0)
    total_files: int | None = Field(default=None, ge=0)
    started_at: datetime | None = None
    deadline_at: datetime | None = None
    warnings: list[ReportWarning] = Field(default_factory=list)
    error: ApiErrorBody | None = None

    @model_validator(mode="after")
    def _error_only_when_terminal_failure(self) -> "ScanStatus":
        failed = self.status in ("failed", "timed_out")
        if failed and self.error is None:
            raise ValueError("failed or timed_out status requires an error")
        if not failed and self.error is not None:
            raise ValueError("error is only allowed for failed or timed_out status")
        return self
