"""Public function pages and result manifest, independent of stored extraction payloads."""
import base64
import hashlib
import hmac
import json
from typing import Literal

from pydantic import Field, StrictInt, create_model, model_validator
from backend.sprint2_contracts import Model, Sprint2File, Sprint2Report
from backend.api_contracts import FunctionPage
from backend.function_priority import PRIORITY_POLICY, with_priority


class FunctionPageResponse(FunctionPage):
    function_page_schema_version: Literal['function-page-v1'] = 'function-page-v1'
    # Rule-based (not ML) function priority; see backend/function_priority.py.
    priority_policy: Literal['function-complexity-percentile-v1'] = PRIORITY_POLICY
    reason: str | None = None
    failed_files: StrictInt = Field(ge=0)

    @model_validator(mode='after')
    def validate_public_page(self):
        if self.attempted_files != self.parsed_files + self.failed_files:
            raise ValueError('Attempted files exclude skipped files')
        if self.syntax_error_files > self.failed_files or len(self.items) > self.total_functions:
            raise ValueError('Invalid coverage or page count')
        keys = set()
        for fn in self.items:
            key = (fn.file_path, fn.qualified_name, fn.definition_index)
            if key in keys:
                raise ValueError('Duplicate function identity')
            keys.add(key)
            if fn.eligibility == 'eligible' and not fn.evidence:
                raise ValueError('Eligible function requires measured evidence')
            for fact in fn.evidence:
                if (fact.name != 'raw_complexity' or type(fact.value) is not int
                        or fact.unit != 'decision_count_plus_one' or fact.window is not None
                        or fact.definition_version != fn.function_policy_version):
                    raise ValueError('Unsupported function evidence')
        return self


def analysis_summary(report):
    files = report['files']
    parsed = sum(f['function_analysis_status'] == 'completed' for f in files)
    skipped = sum(f['function_analysis_status'] == 'skipped' for f in files)
    failed = len(files) - parsed - skipped
    syntax = sum(f['function_analysis_status'] == 'failed' and
                 f['missing_flags'].get('function_count') == 'FUNCTION_PARSE_ERROR' for f in files)
    total = sum(len(f['functions']) for f in files)
    if not files or skipped == len(files):
        status, reason = 'not_run', 'NO_PYTHON_FILES' if not files else 'ALL_FILES_SKIPPED'
    elif not parsed:
        status, reason = 'failed', 'ALL_FILES_SYNTAX_ERROR' if syntax == failed else 'FUNCTION_ANALYSIS_FAILED'
    elif failed or skipped:
        status, reason = 'partial', 'INCOMPLETE_FUNCTION_ANALYSIS'
    else:
        status, reason = 'completed', None if total else 'NO_FUNCTIONS'
    return dict(function_analysis_status=status, reason=reason, attempted_files=parsed + failed,
                parsed_files=parsed, failed_files=failed, syntax_error_files=syntax,
                skipped_files=skipped, total_functions=total)


# Public schemas intentionally exclude internal source lists and history evidence.
PublicFile = create_model('PublicFile', __base__=Model, **{
    name: (field.annotation, field) for name, field in Sprint2File.model_fields.items()
    if name not in ('functions', 'changes')
})
AnalysisSummary = create_model('AnalysisSummary', __base__=Model, **{
    name: (field.annotation, field) for name, field in FunctionPageResponse.model_fields.items()
    if name in ('function_analysis_status', 'reason', 'attempted_files', 'parsed_files',
                'failed_files', 'syntax_error_files', 'skipped_files', 'total_functions')
})
ResultManifest = create_model('ResultManifest', __base__=Model, **{
    **{name: (field.annotation, field) for name, field in Sprint2Report.model_fields.items()
       if name not in ('files', 'commits', 'result_schema_version')},
    'result_schema_version': (Literal['git-report-s2-v4'], 'git-report-s2-v4'),
    'files': (list[PublicFile], ...),
    'function_analysis': (AnalysisSummary, ...),
    'functions_url': (str, ...),
})


def public_result(report):
    # Keep the complete extraction report in SQLite/offline exports. Public v1 is a manifest.
    result = {k: v for k, v in report.items() if k not in ('files', 'commits')}
    result['result_schema_version'] = 'git-report-s2-v4'
    result['files'] = [{k: v for k, v in f.items() if k not in ('functions', 'changes')} for f in report['files']]
    result['function_analysis'] = analysis_summary(report)
    result['functions_url'] = f"/api/v1/scans/{report['scan_id']}/functions"
    return ResultManifest.model_validate_json(json.dumps(result)).model_dump(mode='json')


def function_page(report, limit, cursor, secret):
    # Percentiles are computed over the whole scan, so every page agrees.
    items = sorted(with_priority([fn for f in report['files'] for fn in f['functions']]),
                   key=lambda fn: (fn['file_path'], fn['start_line'], fn['qualified_name'], fn['definition_index']))
    # Bind pagination to immutable report content as well as scan ID/revision.
    digest = hashlib.sha256(json.dumps(report, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    def sign(offset):
        payload = f"{report['scan_id']}:{digest}:{offset}".encode()
        signature = hmac.new(secret.encode(), payload, hashlib.sha256).digest()
        return base64.urlsafe_b64encode(payload + signature).decode().rstrip('=')
    offset = 0
    if cursor is not None:
        try:
            decoded = base64.b64decode(cursor + '=' * (-len(cursor) % 4), altchars=b'-_', validate=True)
            payload = decoded[:-32].decode('ascii')
            sid, fingerprint, index = payload.split(':')
            offset = int(index)
            if (sid != report['scan_id'] or fingerprint != digest or offset <= 0 or offset >= len(items)
                    or not hmac.compare_digest(sign(offset), cursor)):
                raise ValueError()
        except (ValueError, UnicodeError) as exc:
            raise ValueError('INVALID_CURSOR') from exc
    end = offset + limit
    page = dict(scan_id=report['scan_id'], full_commit_hash=report['full_commit_hash'],
                **analysis_summary(report), items=items[offset:end],
                next_cursor=sign(end) if end < len(items) else None, warnings=report['warnings'])
    return FunctionPageResponse.model_validate_json(json.dumps(page)).model_dump(mode='json')
