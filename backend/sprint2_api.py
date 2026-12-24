"""Persistent Sprint 2 v1 service with transitional v2 compatibility routes."""
import argparse
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import io
import os
from pathlib import Path
import secrets
import sys
import threading
import time
import tokenize
from uuid import UUID, uuid4, uuid5, NAMESPACE_URL

from fastapi import BackgroundTasks, Query, Request
from backend.function_pages import function_page, public_result
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from backend.api import create_app as create_legacy_app
from backend.api_contracts import ReportWarning, ScanAccepted, ScanReused, ScanStatus
from backend.extraction import (GitReader, ExtractionError, extract, canonical_hash,
                                runtime_metadata, cache_identity, warning)
from backend.sprint2_contracts import ExtractionConfig, EXTRACTOR_VERSION, FEATURE_SCHEMA, Sprint2Request, Sprint2Report
from backend.storage import ScanStore, database_owner, outside_repository


class AiSuggestionRequest(BaseModel):
    """One function of a completed scan, identified the same way the function pages identify it."""
    model_config = ConfigDict(extra='forbid')
    path: str = Field(min_length=1, max_length=4096)
    qualified_name: str = Field(min_length=1, max_length=1024)
    start_line: int = Field(ge=1)
    complexity_threshold: int = Field(default=15, ge=1, le=1000)


def repository_identity(repository):
    return uuid5(NAMESPACE_URL, Path(repository).resolve().as_uri().casefold() if os.name == 'nt' else Path(repository).resolve().as_uri())


def default_database(repository):
    base = Path(os.environ.get('LOCALAPPDATA') or Path.home() / '.local' / 'share')
    return base / 'GIRA' / 'sprint2' / f'{repository_identity(repository)}.sqlite3'


def persistent_session_token(repository):
    """Reuse one local token across backend restarts for this repository."""
    explicit = os.environ.get('GIRA_SESSION_TOKEN')
    if explicit is not None:
        return explicit
    path = default_database(repository).with_suffix('.token')
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, 'w', encoding='ascii') as stream:
            token = secrets.token_urlsafe(32)
            stream.write(token)
    except FileExistsError:
        token = path.read_text(encoding='ascii').strip()
    if not token or not token.isascii() or any(ord(char) < 33 or ord(char) > 126 for char in token):
        raise ValueError(f'Invalid GIRA session token file: {path}')
    return token


def create_app(repository: Path, token: str, database: Path | None = None,
               config: ExtractionConfig | None = None, pilot_model: Path | None = None,
               *, github: bool = True, label_checker=None, probability_mode: str = 'on'):
    repository = Path(repository).resolve()
    config = config or ExtractionConfig()
    repository_id = repository_identity(repository)
    database = outside_repository(database or default_database(repository), repository)
    store = ScanStore(database)
    if pilot_model is not None:
        from backend.ml.predict_pilot import PilotScorer
        pilot_scorer = PilotScorer(pilot_model)
    else:
        pilot_scorer = None
    app = create_legacy_app(repository, token, repository_id=repository_id)
    # Reuse authentication/error handlers, not the RAM-backed Sprint 1 routes.
    app.router.routes = [route for route in app.router.routes if not getattr(route, 'path', '').startswith('/api/v1/')]

    @asynccontextmanager
    async def lifespan(_app):
        with database_owner(database):
            store.initialize()
            store.recover_interrupted()
            yield

    app.router.lifespan_context = lifespan
    app.state.store = store

    def fail(code, message, status=422):
        return JSONResponse(status_code=status, content={'error': dict(code=code, message=message,
                            request_id=str(uuid4()), retryable=code in ('SCAN_BUSY', 'SCAN_TIMEOUT'), details={})})

    def context(revision):
        reader = GitReader(repository, config)
        sha = reader.validate(revision)
        dirty = github and bool(reader.run('status', '--porcelain'))
        warnings = [warning('DIRTY_WORKING_TREE', 'Only the pinned commit is analyzed; uncommitted changes are excluded.')] if dirty else []
        if reader.run('rev-parse', 'HEAD').decode().strip() != sha:
            warnings.append(warning('WORKSPACE_REVISION_DIFFERS', 'The selected snapshot differs from workspace HEAD. Source line ranges refer to the selected snapshot.'))
        shallow = reader.run('rev-parse', '--is-shallow-repository').decode().strip()
        # Include the actual shallow boundary so deepening a clone invalidates cached results.
        boundary = ''
        if shallow == 'true':
            warnings.append(warning('SHALLOW_HISTORY', 'This clone has incomplete history. Obtain full history before relying on historical features; static analysis can still run.'))
            location = Path(os.fsdecode(reader.run('rev-parse', '--git-path', 'shallow').rstrip(b'\r\n')))
            if not location.is_absolute():
                location = repository / location
            boundary = location.read_text(encoding='ascii')
        runtime = runtime_metadata(reader)
        key = cache_identity(repository_id, sha, config, runtime, {'shallow': shallow, 'boundary': boundary,
                              'workspace_differs': any(w['code'] == 'WORKSPACE_REVISION_DIFFERS' for w in warnings)})
        return sha, warnings, key

    # Set once the scoring routes have loaded (or failed to load) the frozen rank_v6 model.
    ml_ranking_state = {'value': 'unavailable'}

    @app.get('/api/v1/health')
    @app.get('/api/v2/health')
    async def health(request: Request):  # async: answers even when every worker thread is busy
        return dict(status='ready', api_version=request.url.path.split('/api/')[1].split('/')[0],
                    engine_mode='git-python-sprint2', feature_schema_version=FEATURE_SCHEMA,
                    pilot_model_enabled=pilot_scorer is not None,
                    # What the dashboard really runs: v5 probability and the pinned rank_v6 ML ranking.
                    defect_probability=probability_mode, ml_ranking=ml_ranking_state['value'])

    @app.get('/api/v1/repository')
    @app.get('/api/v2/repository')
    def info():
        try:
            sha, warnings, _ = context('HEAD')
            reader = GitReader(repository, config)
            branch = reader.run('rev-parse', '--abbrev-ref', 'HEAD').decode('utf-8', 'replace').strip()
            shallow = reader.run('rev-parse', '--is-shallow-repository').strip() == b'true'
            return dict(repository_id=str(repository_id), root_path=str(repository), full_commit_hash=sha,
                        branch=None if branch == 'HEAD' else branch, shallow=shallow,
                        configuration=config.model_dump(mode='json'), warnings=warnings)
        except ExtractionError as exc:
            return fail(exc.code, str(exc))

    def work(scan_id, sha, request, initial_warnings):
        status = ScanStatus(scan_id=scan_id, status='running', phase='extracting_git_and_python', processed_files=0,
                            started_at=datetime.now(timezone.utc), warnings=initial_warnings).model_dump(mode='json')
        store.update(scan_id, status)
        try:
            extracted = extract(repository, sha, config)
            result = dict(scan_id=str(scan_id), repository_id=str(repository_id), revision=request.revision,
                          **extracted.model_dump(mode='json'))
            combined = initial_warnings + result['warnings']
            unique = {(w['code'], w.get('file_path')): w for w in combined}
            result['warnings'] = list(unique.values())
            import json
            result = Sprint2Report.model_validate_json(json.dumps(result)).model_dump(mode='json')
            status.update(status='completed', phase='completed', progress_percent=100,
                          processed_files=len(result['files']), total_files=len(result['files']), warnings=result['warnings'])
            store.update(scan_id, status, result)  # status and report published in one transaction
        except Exception as exc:
            code = exc.code if isinstance(exc, ExtractionError) else 'WORKER_FAILED'
            message = str(exc) if isinstance(exc, ExtractionError) else 'The scan failed; check the repository and service environment.'
            status.update(status='timed_out' if code == 'SCAN_TIMEOUT' else 'failed', phase='failed',
                          error=dict(code=code, message=message, request_id=None, retryable=True, details={}))
            store.update(scan_id, status)

    @app.post('/api/v1/scans')
    @app.post('/api/v2/scans')
    def submit(body: Sprint2Request, background: BackgroundTasks, request: Request):
        # Mounted GitHub sessions run under /github/<session>; returned URLs must keep that prefix,
        # otherwise a client that follows status_url polls the bound local repository instead.
        prefix = request.scope.get('root_path', '') + '/api/' + request.url.path.split('/api/')[1].split('/')[0]
        if body.repository_id != repository_id:
            return fail('REPOSITORY_MISMATCH', 'This service only scans its bound repository.')
        try:
            sha, warnings, key = context(body.revision)
            if body.reuse_completed:
                previous = store.reusable(repository_id, key, warnings)
                if previous:
                    return ScanReused(scan_id=UUID(previous), status='completed', reused=True, full_commit_hash=sha,
                                      status_url=f'{prefix}/scans/{previous}', result_url=f'{prefix}/scans/{previous}/result')
            scan_id = uuid4()
            status = ScanStatus(scan_id=scan_id, status='accepted', processed_files=0,
                                warnings=[ReportWarning.model_validate(item) for item in warnings]).model_dump(mode='json')
            store.reserve(scan_id, repository_id, sha, FEATURE_SCHEMA, canonical_hash(config.model_dump(mode='json')),
                          key, body.model_dump(mode='json'), config.model_dump(mode='json'), status)
            background.add_task(work, scan_id, sha, body, warnings)
            accepted = ScanAccepted(scan_id=scan_id, status='accepted', reused=False, full_commit_hash=sha,
                                    status_url=f'{prefix}/scans/{scan_id}')
            return JSONResponse(status_code=202, content=accepted.model_dump(mode='json'))
        except ExtractionError as exc:
            return fail(exc.code, str(exc), 409 if exc.code == 'SCAN_BUSY' else 422)

    @app.get('/api/v1/scans/{scan_id}')
    @app.get('/api/v2/scans/{scan_id}')
    def status(scan_id: str):
        row = store.get(scan_id, repository_id)
        return row['status'] if row else fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)

    @app.get('/api/v1/scans/{scan_id}/result')
    @app.get('/api/v2/scans/{scan_id}/result')
    def result(scan_id: str, request: Request):
        row = store.get(scan_id, repository_id)
        if row is None:
            return fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)
        if row['status']['status'] != 'completed':
            return fail('RESULT_NOT_READY', 'This scan has no completed report.', 409)
        if '/api/v1/' in request.url.path:
            if row['result']['extractor_version'] != EXTRACTOR_VERSION:
                return fail('RESCAN_REQUIRED', 'Run a new scan to use the current function analysis contract.', 409)
            return public_result(row['result'])
        return row['result']

    @app.get('/api/v1/scans/{scan_id}/functions')
    @app.get('/api/v2/scans/{scan_id}/functions')
    def functions(scan_id: str, limit: int = Query(default=100, ge=1, le=500),
                  cursor: str | None = Query(default=None, min_length=1, max_length=1024)):
        row = store.get(scan_id, repository_id)
        if row is None:
            return fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)
        if row['status']['status'] != 'completed':
            return fail('RESULT_NOT_READY', 'This scan has no completed report.', 409)
        if row['result']['extractor_version'] != EXTRACTOR_VERSION:
            return fail('RESCAN_REQUIRED', 'Run a new scan to use the current function analysis contract.', 409)
        try:
            return function_page(row['result'], limit, cursor, token)
        except ValueError as exc:
            if str(exc) != 'INVALID_CURSOR':
                raise
            return fail('INVALID_CURSOR', 'Cursor is invalid or belongs to another report.', 422)

    @app.get('/api/v1/scans/{scan_id}/source')
    def source(scan_id: str, path: str = Query(min_length=1, max_length=4096)):
        """Preview only a Python blob recorded in the completed pinned scan."""
        row = store.get(scan_id, repository_id)
        if row is None:
            return fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)
        if row['status']['status'] != 'completed':
            return fail('RESULT_NOT_READY', 'This scan has no completed report.', 409)
        report = row['result']
        if report['extractor_version'] != EXTRACTOR_VERSION:
            return fail('RESCAN_REQUIRED', 'Run a new scan to inspect source with the current contract.', 409)
        file = next((item for item in report['files'] if item['path'] == path), None)
        if file is None:
            return fail('SOURCE_NOT_IN_SCAN', 'The requested file is not in this completed scan.', 404)
        if file['function_analysis_status'] == 'skipped':
            return fail('SOURCE_UNAVAILABLE', 'Source preview is unavailable for this skipped file.', 409)
        reader = GitReader(repository, config)
        try:
            size = int(reader.run('cat-file', '-s', file['blob_id']).strip())
            if size > min(config.max_blob_bytes, 256 * 1024):
                return fail('SOURCE_TOO_LARGE', 'Source preview is limited to 256 KiB.', 413)
            raw = reader.run('cat-file', 'blob', file['blob_id'], max_bytes=size)
            encoding, _ = tokenize.detect_encoding(io.BytesIO(raw).readline)
            content = raw.decode(encoding)
        except (ExtractionError, UnicodeError, SyntaxError, ValueError, LookupError):
            return fail('SOURCE_UNAVAILABLE', 'The pinned source blob cannot be decoded or read.', 409)
        return dict(scan_id=scan_id, full_commit_hash=report['full_commit_hash'],
                    path=path, blob_id=file['blob_id'], content=content)

    @app.get('/api/v1/scans/{scan_id}/findings')
    def findings(scan_id: str, path: str = Query(min_length=1, max_length=4096),
                 complexity_threshold: int = Query(default=15, ge=1, le=1000)):
        from backend.code_findings import code_findings
        payload = source(scan_id, path)
        if not isinstance(payload, dict):
            return payload
        row = store.get(scan_id, repository_id)
        file = next(item for item in row['result']['files'] if item['path'] == path)
        try:
            items = code_findings(payload['content'], file['functions'], complexity_threshold, path)
        except (RecursionError, ValueError, MemoryError):
            return fail('FINDINGS_UNAVAILABLE', 'Source exceeds static analysis limits.', 409)
        return dict(findings_schema_version='code-findings-v1', scan_id=scan_id,
                    full_commit_hash=payload['full_commit_hash'], path=path,
                    complexity_threshold=complexity_threshold, items=items)

    def read_blobs(blob_ids):
        """blob id -> raw bytes, with one `git cat-file --batch` instead of one Git process per file."""
        blobs = {}
        if not blob_ids:
            return blobs
        try:
            out = GitReader(repository, config).run(
                'cat-file', '--batch', stdin=''.join(f"{blob}\n" for blob in blob_ids).encode('ascii'),
                max_bytes=256 * 1024 * 1024)
            pos = 0
            while pos < len(out):
                end = out.index(b'\n', pos)
                header = out[pos:end].split()
                pos = end + 1
                if len(header) == 3 and header[1] == b'blob':
                    size = int(header[2])
                    blobs[header[0].decode('ascii')] = out[pos:pos + size]
                    pos += size + 1
        except (ExtractionError, ValueError):
            blobs = {}
        return blobs

    def pinned_blobs(report):
        """path -> raw bytes of each readable pinned Python blob (None when skipped, missing or too large)."""
        wanted = [f for f in report['files'] if f.get('function_analysis_status') != 'skipped' and f.get('blob_id')]
        blobs = read_blobs([f['blob_id'] for f in wanted])
        result = {file['path']: None for file in report['files']}
        for file in wanted:
            raw = blobs.get(file['blob_id'])
            if raw is not None and len(raw) <= config.max_blob_bytes:
                result[file['path']] = raw
        return result

    health_cache = {}  # scan_id -> payload; a completed scan is immutable, so its health never changes

    @app.get('/api/v1/scans/{scan_id}/code-health')
    def code_health_route(scan_id: str):
        """Rule-based Code Health (1-10) and hotspots for every file of a completed scan; not a probability."""
        from backend.code_health import code_health
        from backend.review_priority import ReviewPriorityError, review_priority
        row = store.get(scan_id, repository_id)
        if row is None:
            return fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)
        if row['status']['status'] != 'completed':
            return fail('RESULT_NOT_READY', 'This scan has no completed report.', 409)
        report = row['result']
        if report['extractor_version'] != EXTRACTOR_VERSION:
            return fail('RESCAN_REQUIRED', 'Run a new scan to compute code health with the current contract.', 409)
        if scan_id in health_cache:
            return health_cache[scan_id]
        sources = {file['path']: None for file in report['files']}
        for path, raw in pinned_blobs(report).items():
            if raw is None:
                continue
            try:
                encoding, _ = tokenize.detect_encoding(io.BytesIO(raw).readline)
                sources[path] = raw.decode(encoding)
            except (UnicodeError, SyntaxError, ValueError, LookupError):
                continue
        try:
            churn_top = {item['path']: item['priority'] == 'top' for item in review_priority(report)['files']}
        except ReviewPriorityError:
            churn_top = None  # e.g. shallow history: health still works, hotspots are not claimed
        payload = dict(scan_id=scan_id, full_commit_hash=report['full_commit_hash'],
                       feature_schema_version=FEATURE_SCHEMA, **code_health(report, sources, churn_top))
        if len(health_cache) >= 8:
            health_cache.pop(next(iter(health_cache)))
        health_cache[scan_id] = payload
        return payload

    security_cache = {}  # scan_id -> payload; Bandit and the secret scan run once per completed scan

    def commit_files(sha):
        """(path, size, raw bytes or None) for every regular file of the commit; large and binary files are not read."""
        from backend.secret_scan import MAX_FILE_BYTES, skipped
        listing = GitReader(repository, config).run('ls-tree', '-r', '-z', '--long', '--full-tree', sha,
                                                    max_bytes=64 * 1024 * 1024)
        entries = []
        for record in listing.split(b'\0'):
            if not record:
                continue
            meta, _, raw_path = record.partition(b'\t')
            parts = meta.split()
            if len(parts) != 4 or parts[1] != b'blob' or parts[0] == b'120000' or not parts[3].isdigit():
                continue  # submodules, symbolic links
            entries.append((os.fsdecode(raw_path).replace('\\', '/'), int(parts[3]), parts[2].decode('ascii')))
            if len(entries) >= 50000:
                break
        wanted, budget = [], 64 * 1024 * 1024
        for path, size, blob in entries:
            if skipped(path, size) is None and size <= budget:
                wanted.append(blob)
                budget -= size
        blobs = read_blobs(wanted)
        return [(path, size, blobs.get(blob)) for path, size, blob in entries]

    @app.get('/api/v1/scans/{scan_id}/security')
    def security_route(scan_id: str):
        """Advisory security warnings from Bandit for the pinned Python files; not part of any ranking."""
        from backend.secret_scan import secret_scan
        from backend.security_scan import POLICY, STATUS, SecurityScanError, security_scan
        row = store.get(scan_id, repository_id)
        if row is None:
            return fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)
        if row['status']['status'] != 'completed':
            return fail('RESULT_NOT_READY', 'This scan has no completed report.', 409)
        report = row['result']
        if report['extractor_version'] != EXTRACTOR_VERSION:
            return fail('RESCAN_REQUIRED', 'Run a new scan to check security with the current contract.', 409)
        if scan_id in security_cache:
            return security_cache[scan_id]
        try:
            result = dict(security_scan(pinned_blobs(report)), error=None)
        except SecurityScanError as exc:
            result = dict(status=STATUS, policy=POLICY, tool=dict(name='bandit', version=None), files_scanned=0,
                          summary=dict(high=0, medium=0, low=0), total=0, truncated=False, items=[], unavailable_files=[],
                          error=dict(code=exc.code, message=str(exc)))
        try:
            secrets = secret_scan(commit_files(report['full_commit_hash']))
        except ExtractionError:
            return fail('SECURITY_FAILED', 'The files of the scanned commit could not be read.', 500)
        payload = dict(scan_id=scan_id, full_commit_hash=report['full_commit_hash'], **result, secrets=secrets)
        if len(security_cache) >= 8:
            security_cache.pop(next(iter(security_cache)))
        security_cache[scan_id] = payload
        return payload

    @app.post('/api/v1/scans/{scan_id}/ai-suggestions')
    def ai_suggestions_route(scan_id: str, body: AiSuggestionRequest, request: Request):
        """Short refactoring suggestions from DeepSeek for one scanned function; advisory, never part of a score."""
        from backend import ai_suggestions as ai
        from backend.code_findings import code_findings
        from backend.code_health import file_health
        from backend.review_priority import ReviewPriorityError, review_priority

        def ai_fail(exc):
            return JSONResponse(status_code=exc.status_code, content={'error': dict(
                code=exc.code, message=str(exc), request_id=str(uuid4()), retryable=exc.retryable, details={})})

        payload = source(scan_id, body.path)
        if not isinstance(payload, dict):
            return payload
        report = store.get(scan_id, repository_id)['result']
        file = next(item for item in report['files'] if item['path'] == body.path)
        function = next((fn for fn in file['functions'] if fn['qualified_name'] == body.qualified_name
                         and fn['start_line'] == body.start_line), None)
        if function is None:
            return fail('FUNCTION_NOT_IN_SCAN', 'The function is not in this completed scan. Scan again and retry.', 404)
        try:
            health = file_health(payload['content'], file['functions'], file.get('executable_loc'), body.path)
        except (RecursionError, ValueError, MemoryError):
            health = None
        try:
            ranks = review_priority(report)['files']
            entry = next((item for item in ranks if item['path'] == body.path), None)
            priority = None if entry is None else dict(rank=entry['rank'], total=len(ranks), top=entry['priority'] == 'top')
        except ReviewPriorityError:
            priority = None
        try:
            inside = [item for item in code_findings(payload['content'], [], body.complexity_threshold, body.path)
                      if item['start_line'] >= function['start_line'] and item['end_line'] <= function['end_line']]
        except (RecursionError, ValueError, MemoryError):
            inside = []
        facts = ai.assessment(function, body.complexity_threshold, health, priority, inside)
        try:
            route = ai.resolve_route(request.headers.get('x-gira-ai-key'), request.headers.get('x-gira-ai-proxy'),
                                     request.headers.get('x-gira-install-id'))
            text, truncated = ai.function_source(payload['content'], function['start_line'], function['end_line'])
            messages = ai.build_messages(body.path, facts, text, truncated)
            if route[0] == 'direct':
                (suggestions, model, usage, cut), attempts = ai.with_retries(
                    lambda timeout: ai.request_suggestions(messages, route[1], timeout=timeout))
                quota = None
            else:
                (suggestions, model, usage, cut, quota), attempts = ai.with_retries(
                    lambda timeout: ai.request_suggestions_via_proxy(messages, route[1], route[2], timeout=timeout))
        except ai.AiSuggestionError as exc:
            return ai_fail(exc)
        return dict(policy=ai.POLICY, status=ai.STATUS, scan_id=scan_id, full_commit_hash=report['full_commit_hash'],
                    path=body.path, qualified_name=function['qualified_name'], start_line=function['start_line'],
                    end_line=function['end_line'], model=model, assessment=facts, suggestions=suggestions,
                    items=ai.structure_suggestions(suggestions, function['start_line'], function['end_line']),
                    source_truncated=truncated, answer_truncated=cut, usage=usage,
                    via='own_key' if route[0] == 'direct' else 'gira_proxy', quota=quota, attempts=attempts)

    if pilot_scorer is not None:
        @app.get('/api/v1/scans/{scan_id}/pilot-scores')
        def pilot_scores(scan_id: str):
            row = store.get(scan_id, repository_id)
            if row is None:
                return fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)
            if row['status']['status'] != 'completed':
                return fail('RESULT_NOT_READY', 'This scan has no completed report.', 409)
            if row['result']['extractor_version'] != EXTRACTOR_VERSION:
                return fail('RESCAN_REQUIRED', 'Run a new scan for pilot feature compatibility.', 409)
            try:
                scores = pilot_scorer.score(row['result'])
            except ValueError:
                return fail('PILOT_FEATURES_UNAVAILABLE', 'This scan cannot be scored by the pilot model.', 409)
            return {
                'scan_id': scan_id,
                'status': 'pilot_not_validated',
                'feature_schema_version': FEATURE_SCHEMA,
                'model_sha256': pilot_scorer.artifact_sha256,
                'scores': scores,
            }

    if github:
        from backend.github_import import install_github_routes
        from functools import partial
        factory = partial(create_app, probability_mode=probability_mode)
        install_github_routes(app, token, database.parent / "github", config, factory, pilot_model)
    from backend.scoring_routes import register_scoring_routes
    ml_ranking_state['value'] = 'experimental' if register_scoring_routes(app, store, repository_id, pilot_scorer) else 'unavailable'
    from backend.label_routes import register_label_routes
    register_label_routes(app, store, repository, repository_id, config, label_checker, probability_mode)
    return app


def _pipe_bytes_waiting(fd):
    """Windows: bytes ready to read on the pipe `fd`, without blocking. Raises OSError when the pipe is closed."""
    import ctypes
    import msvcrt
    from ctypes import wintypes
    peek = ctypes.WinDLL('kernel32', use_last_error=True).PeekNamedPipe
    peek.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD, wintypes.LPVOID,
                     ctypes.POINTER(wintypes.DWORD), wintypes.LPVOID]
    peek.restype = wintypes.BOOL
    waiting = wintypes.DWORD()
    if not peek(msvcrt.get_osfhandle(fd), None, 0, None, ctypes.byref(waiting), None):
        raise ctypes.WinError(ctypes.get_last_error())
    return waiting.value


def _wait_for_eof(fd, poll_seconds):
    """Return when the other end of the pipe `fd` is closed.

    On Windows a pending read holds a lock on the pipe, and everything else that touches the stdin handle then waits
    too: a Git child that inherits it, or a DLL that checks the standard handles while it loads (numpy). The DLL case
    also holds the loader lock, so the whole service froze. So never leave a read pending there: look, then sleep.
    """
    if os.name != 'nt':
        while os.read(fd, 4096):
            pass
        return
    while True:
        waiting = _pipe_bytes_waiting(fd)
        if waiting:
            os.read(fd, min(waiting, 4096))
        else:
            time.sleep(poll_seconds)


def watch_parent(server, stream=None, grace_seconds=10.0, hard_exit=os._exit, poll_seconds=0.5):
    """Stop `server` when the process that started us goes away (CK-043).

    The VS Code extension starts the backend with a pipe on stdin and never writes to it. When the extension host ends
    in any way (normal close, crash, Task Manager kill), the OS closes its end of the pipe, which is noticed here.
    Then the server is asked to stop; if a running scan keeps it busy for longer than `grace_seconds`, the process exits
    anyway. That is safe: SQLite commits are atomic and `recover_interrupted` marks the unfinished scan on the next start.
    """
    # The raw descriptor, not sys.stdin.buffer: a thread inside the buffered reader crashes the interpreter at shutdown.
    fd = (stream if stream is not None else sys.stdin).fileno()

    def run():
        try:
            _wait_for_eof(fd, poll_seconds)
        except (OSError, ValueError):
            pass  # a broken or closed pipe means the same thing as EOF
        server.should_exit = True
        if grace_seconds is not None:
            time.sleep(grace_seconds)
            hard_exit(0)

    thread = threading.Thread(target=run, name='gira-parent-watch', daemon=True)
    thread.start()
    return thread


def main():
    import uvicorn
    parser = argparse.ArgumentParser(description='GIRA Sprint 2 service (v1 plus transitional v2 compatibility)')
    parser.add_argument('--repository', type=Path, required=True)
    parser.add_argument('--database', type=Path)
    parser.add_argument('--config', type=Path)
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--exit-with-parent', action='store_true',
                        help='Stop when stdin closes, i.e. when the process that started the service (the VS Code '
                             'extension) ends. Leave off when running the service by hand in a terminal.')
    parser.add_argument('--pilot-model', type=Path,
                        help='Explicit path to a trusted local pilot .joblib artifact')
    parser.add_argument('--defect-probability', choices=('off', 'on'), default='on',
                        help='v5 defect probability from user-confirmed bug-fix labels (passed holdout v5); off hides it')
    args = parser.parse_args()
    config = ExtractionConfig.model_validate_json(args.config.read_text(encoding='utf-8')) if args.config else ExtractionConfig()
    app = create_app(args.repository, persistent_session_token(args.repository), args.database,
                     config, args.pilot_model, probability_mode=args.defect_probability)
    server = uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', port=args.port))
    if args.exit_with_parent:
        watch_parent(server)
    server.run()


if __name__ == '__main__':
    main()
