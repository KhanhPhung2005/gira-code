import re
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import (
    AwareDatetime,
    StrictInt,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictFloat,
    StrictStr,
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
    # null for worker errors that have no originating HTTP request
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
    reused: StrictBool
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
    processed_files: StrictInt = Field(ge=0)
    total_files: StrictInt | None = Field(default=None, ge=0)
    started_at: AwareDatetime | None = None
    deadline_at: AwareDatetime | None = None
    warnings: list[ReportWarning] = Field(default_factory=list)
    error: ApiErrorBody | None = None

    @model_validator(mode="after")
    def _error_only_when_terminal_failure(self) -> "ScanStatus":
        if self.total_files is not None and self.processed_files > self.total_files:
            raise ValueError("processed_files must not exceed total_files")
        failed = self.status in ("failed", "timed_out")
        if failed and self.error is None:
            raise ValueError("failed or timed_out status requires an error")
        if not failed and self.error is not None:
            raise ValueError("error is only allowed for failed or timed_out status")
        return self


class ScanReused(ScanAccepted):
    status: Literal["completed"] = "completed"
    reused: Literal[True] = True
    result_url: str = Field(min_length=1)


class ScanFailure(ApiErrorBody):
    # Worker errors have no originating HTTP request ID.
    request_id: UUID | None = None


class ContractModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


EvidenceValue = StrictBool | StrictInt | StrictFloat | StrictStr


class FunctionEvidence(ContractModel):
    name: str = Field(min_length=1)
    value: EvidenceValue
    unit: str = Field(min_length=1)
    definition_version: str = Field(min_length=1)
    source_kind: Literal["static_analysis"]
    source_revision: GitOid
    window: str | None = None


class FunctionResult(ContractModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        regex_engine="python-re",
    )

    file_path: str = Field(
        min_length=1,
        pattern=r"^(?!/)(?!.*[\\:])(?!.*(?:^|/)\.\.(?:/|$)).+",
    )
    qualified_name: str = Field(min_length=1)
    definition_index: StrictInt = Field(ge=1)
    start_line: StrictInt = Field(ge=1)
    end_line: StrictInt = Field(ge=1)
    raw_complexity: StrictInt | None = Field(default=None, ge=1)
    priority_percentile: float | None = Field(default=None, ge=0, le=1)
    eligibility: Literal["eligible", "ineligible"]
    reason: str | None = None
    function_policy_version: str = Field(min_length=1)
    evidence: list[FunctionEvidence] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_function(self):
        if self.end_line < self.start_line:
            raise ValueError("end_line must be greater than or equal to start_line")
        if self.eligibility == "eligible" and self.raw_complexity is None:
            raise ValueError("eligible functions require raw_complexity")
        if self.eligibility == "ineligible":
            if not self.reason:
                raise ValueError("ineligible functions require a reason")
            if self.priority_percentile is not None:
                raise ValueError("ineligible functions cannot have a priority percentile")
        for fact in self.evidence:
            if fact.name == "raw_complexity" and fact.value != self.raw_complexity:
                raise ValueError("raw_complexity evidence must match raw_complexity")
        return self


class FunctionPage(ContractModel):
    scan_id: UUID
    full_commit_hash: GitOid
    function_analysis_status: Literal["not_run", "completed", "partial", "failed"]

    attempted_files: StrictInt = Field(ge=0)
    parsed_files: StrictInt = Field(ge=0)
    syntax_error_files: StrictInt = Field(ge=0)
    skipped_files: StrictInt = Field(ge=0)
    total_functions: StrictInt = Field(ge=0)

    items: list[FunctionResult]
    next_cursor: str | None = None
    warnings: list[ReportWarning] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_page(self):
        if self.parsed_files > self.attempted_files:
            raise ValueError("parsed_files cannot exceed attempted_files")
        if self.syntax_error_files > self.attempted_files:
            raise ValueError("syntax_error_files cannot exceed attempted_files")

        for function in self.items:
            for fact in function.evidence:
                if fact.source_revision != self.full_commit_hash:
                    raise ValueError(
                        "evidence source_revision must match full_commit_hash"
                    )
        return self

    
class FileFeatures(ContractModel):
    model_config = ConfigDict(extra="forbid", strict=True, regex_engine="python-re")
    path: str = Field(min_length=1, pattern=r"^(?!/)(?!.*[\\:])(?!.*(?:^|/)\.\.(?:/|$)).+")
    added_lines: int = Field(ge=0)
    deleted_lines: int = Field(ge=0)
    churn: int = Field(ge=0)
    touching_commits: int = Field(ge=0)
    contributor_count: int = Field(ge=0)
    risk_score: None = None
    functions: None = None

    @model_validator(mode="after")
    def valid_churn(self):
        if self.churn != self.added_lines + self.deleted_lines:
            raise ValueError("churn must equal added_lines + deleted_lines")
        return self


class ScanResult(ContractModel):
    result_schema_version: Literal["git-report-s1-v1"]
    feature_schema_version: Literal["file-git-v1-draft"]
    scan_id: UUID
    repository_id: UUID
    revision: str
    full_commit_hash: GitOid
    files: list[FileFeatures]
    warnings: list[ReportWarning]


class Health(ContractModel):
    status: Literal["ready"]
    api_version: Literal["v1"]
    engine_mode: Literal["git-metrics-prototype"]

