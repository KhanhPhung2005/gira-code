"""Versioned Sprint 2 extraction contract; shared by offline and online callers."""
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.api_contracts import FunctionResult, GitOid, ReportWarning, ScanRequest

EXTRACTOR_VERSION = 'git-python-s2-5'
FEATURE_SCHEMA = 'file-python-s2-v4'
FUNCTION_POLICY = 'python-ast-decisions-v1'
HISTORY_POLICY = 'first-parent-rename50-v1'
SCOPED_CLOCK_POLICY = 'first-parent-rename50-scoped-clock-v2'
FEATURE_NAMES = (
    'added_lines', 'deleted_lines', 'churn', 'relative_churn', 'touching_commits',
    'change_frequency', 'contributor_count', 'file_age_days', 'recency_days',
    'loc', 'executable_loc', 'function_count', 'max_complexity',
)


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)


class ExtractionConfig(Model):
    model_config = ConfigDict(extra='forbid', frozen=True, strict=True)
    history_scope: Literal['all'] = 'all'
    # Online scans default to the scoped-clock policy used to build the validated v5 data,
    # so served features match training features; v1 stays selectable for older reports.
    history_policy: Literal['first-parent-rename50-v1', 'first-parent-rename50-scoped-clock-v2'] = SCOPED_CLOCK_POLICY
    function_policy: Literal['python-ast-decisions-v1'] = FUNCTION_POLICY
    exclusions: tuple[str, ...] = ('.git', '.venv', 'venv', 'node_modules', '__pycache__', 'vendor', 'dist', 'build')
    max_commits: int = Field(default=10000, ge=1, le=100000)
    max_files: int = Field(default=2000, ge=1, le=10000)
    max_blob_bytes: int = Field(default=2 * 1024 * 1024, ge=1, le=20 * 1024 * 1024)
    max_total_blob_bytes: int = Field(default=200 * 1024 * 1024, ge=1, le=1024 * 1024 * 1024)
    timeout_seconds: int = Field(default=120, ge=1, le=3600)

    @model_validator(mode='after')
    def validate_exclusions(self):
        if any(not x or '/' in x or '\\' in x or x in ('.', '..') for x in self.exclusions):
            raise ValueError('Exclusions must be individual nonempty directory names')
        return self


class Sprint2Request(ScanRequest):
    model_id: Literal['git-metrics-only'] = 'git-metrics-only'
    configuration_id: Literal['python-sprint2-v2'] = 'python-sprint2-v2'


class CommitMetadata(Model):
    commit: GitOid
    parents: list[GitOid]
    committed_at: int
    authored_at: int
    author_email: str
    on_first_parent: bool
    in_window: bool


class ChangeEvidence(Model):
    commit: GitOid
    path: str
    previous_path: str | None = None
    status: str
    added_lines: int | None = Field(ge=0)
    deleted_lines: int | None = Field(ge=0)
    in_window: bool


class Sprint2File(Model):
    path: str
    blob_id: GitOid
    added_lines: int | None = Field(default=None, ge=0)
    deleted_lines: int | None = Field(default=None, ge=0)
    churn: int | None = Field(default=None, ge=0)
    relative_churn: float | None = Field(default=None, ge=0)
    touching_commits: int | None = Field(default=None, ge=0)
    change_frequency: float | None = Field(default=None, ge=0)
    contributor_count: int | None = Field(default=None, ge=0)
    file_age_days: float | None = Field(default=None, ge=0)
    recency_days: float | None = Field(default=None, ge=0)
    loc: int | None = Field(default=None, ge=0)
    executable_loc: int | None = Field(default=None, ge=0)
    function_count: int | None = Field(default=None, ge=0)
    max_complexity: int | None = Field(default=None, ge=1)
    missing_flags: dict[str, str] = Field(default_factory=dict)
    function_analysis_status: Literal['completed', 'failed', 'skipped']
    functions: list[FunctionResult] = Field(default_factory=list)
    changes: list[ChangeEvidence] = Field(default_factory=list)
    risk_score: None = None

    @model_validator(mode='after')
    def validate_features(self):
        if set(self.missing_flags) - set(FEATURE_NAMES) or any(not reason for reason in self.missing_flags.values()):
            raise ValueError('Missing flags must name known features and contain a reason')
        for name in FEATURE_NAMES:
            if (getattr(self, name) is None) != (name in self.missing_flags):
                raise ValueError(f'{name}: null requires a missing reason; observed values must not have one')
        if self.churn is not None:
            if (self.added_lines is None or self.deleted_lines is None or
                    self.churn != self.added_lines + self.deleted_lines):
                raise ValueError('churn must equal added_lines + deleted_lines')
        if self.relative_churn is not None:
            if self.added_lines is None or self.executable_loc is None or self.executable_loc <= 0:
                raise ValueError('relative_churn requires added_lines and positive executable_loc')
            expected = self.added_lines / self.executable_loc
            if abs(self.relative_churn - expected) > 1e-12:
                raise ValueError('relative_churn must equal added_lines / executable_loc')
        if self.executable_loc == 0 and self.missing_flags.get('relative_churn') != 'ZERO_EXECUTABLE_LOC':
            raise ValueError('zero executable_loc requires missing relative_churn reason ZERO_EXECUTABLE_LOC')
        if self.function_analysis_status == 'completed':
            if self.function_count != len(self.functions):
                raise ValueError('function_count must match extracted functions')
        elif self.functions or self.function_count is not None:
            raise ValueError('Failed/skipped analysis cannot report extracted functions')
        return self


class ExtractionResult(Model):
    result_schema_version: Literal['git-report-s2-v3'] = 'git-report-s2-v3'
    feature_schema_version: Literal['file-python-s2-v4'] = FEATURE_SCHEMA
    extractor_version: Literal['git-python-s2-5'] = EXTRACTOR_VERSION
    full_commit_hash: GitOid
    snapshot_timestamp: int
    window_start_timestamp: int
    configuration: ExtractionConfig
    configuration_hash: str
    runtime: dict[str, str]
    history_complete: bool
    commits: list[CommitMetadata]
    files: list[Sprint2File]
    warnings: list[ReportWarning]


class Sprint2Report(ExtractionResult):
    scan_id: UUID
    repository_id: UUID
    revision: str


def feature_vector(file: Sprint2File) -> dict[str, int | float | None]:
    """The one feature mapping consumed by both training exports and inference."""
    return {name: getattr(file, name) for name in FEATURE_NAMES}
