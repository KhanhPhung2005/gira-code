from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ScanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    repository_id: str = Field(min_length=1)
    revision: str = Field(min_length=1)
    model_id: str = Field(min_length=1)
    configuration_id: str = Field(min_length=1)
    reuse_completed: bool


class ScanAccepted(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    scan_id: UUID
    status: Literal["accepted"]
    reused: Literal[False]
    full_commit_hash: str = Field(pattern=r"^[0-9a-f]{40}$")
    status_url: str = Field(min_length=1)


class ScanReused(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    scan_id: UUID
    status: Literal["completed"]
    reused: Literal[True]
    full_commit_hash: str = Field(pattern=r"^[0-9a-f]{40}$")
    result_url: str = Field(min_length=1)


class ScanFailure(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    code: str = Field(min_length=1)
    message: str = Field(min_length=1)
    retryable: bool


class ScanStatus(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    scan_id: UUID
    status: Literal["accepted", "running", "completed", "failed", "timed_out"]
    phase: str | None = None
    progress_percent: int | None = Field(default=None, ge=0, le=100)
    processed_files: int = Field(ge=0)
    total_files: int | None = Field(default=None, ge=0)
    started_at: datetime | None = None
    deadline_at: datetime | None = None
    warnings: list[str] = Field(default_factory=list)
    error: ScanFailure | None = None

    @model_validator(mode="after")
    def check_error_for_status(self):
        if self.status in {"failed", "timed_out"} and self.error is None:
            raise ValueError("failed or timed_out status requires error")
        if self.status not in {"failed", "timed_out"} and self.error is not None:
            raise ValueError("only failed or timed_out status may contain error")
        return self


class ApiErrorBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    code: str = Field(min_length=1)
    message: str = Field(min_length=1)
    request_id: UUID
    retryable: bool
    details: dict[str, str] = Field(default_factory=dict)


class ApiErrorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    error: ApiErrorBody
