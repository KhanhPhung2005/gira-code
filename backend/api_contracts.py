from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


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
