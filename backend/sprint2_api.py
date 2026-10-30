"""Run the persistent Sprint 2 service alongside the legacy v1 routes."""
import argparse
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import os
from pathlib import Path
from uuid import uuid4, uuid5, NAMESPACE_URL

from fastapi import BackgroundTasks
from fastapi.responses import JSONResponse

from backend.api import create_app as create_legacy_app
from backend.api_contracts import FunctionPage, ScanAccepted, ScanReused, ScanStatus
from backend.extraction import (GitReader, ExtractionError, extract, canonical_hash,
                                runtime_metadata, cache_identity, warning)
from backend.sprint2_contracts import ExtractionConfig, FEATURE_SCHEMA, Sprint2Request, Sprint2Report
from backend.storage import ScanStore, database_owner, outside_repository


def repository_identity(repository):
    return uuid5(NAMESPACE_URL, Path(repository).resolve().as_uri().casefold() if os.name == 'nt' else Path(repository).resolve().as_uri())


def default_database(repository):
    base = Path(os.environ.get('LOCALAPPDATA') or Path.home() / '.local' / 'share')
    return base / 'GIRA' / 'sprint2' / f'{repository_identity(repository)}.sqlite3'


def create_app(repository: Path, token: str, database: Path | None = None, config: ExtractionConfig | None = None):
    repository = Path(repository).resolve()
    config = config or ExtractionConfig()
    repository_id = repository_identity(repository)
    database = outside_repository(database or default_database(repository), repository)
    store = ScanStore(database)
    app = create_legacy_app(repository, token, repository_id=repository_id)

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
        dirty = bool(reader.run('status', '--porcelain'))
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

    @app.get('/api/v2/health')
    def health():
        return dict(status='ready', api_version='v2', engine_mode='git-python-sprint2', feature_schema_version=FEATURE_SCHEMA)

    @app.get('/api/v2/repository')
    def info():
        try:
            sha, warnings, _ = context('HEAD')
            return dict(repository_id=str(repository_id), root_path=str(repository), full_commit_hash=sha,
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

    @app.post('/api/v2/scans')
    def submit(body: Sprint2Request, background: BackgroundTasks):
        if body.repository_id != repository_id:
            return fail('REPOSITORY_MISMATCH', 'This service only scans its bound repository.')
        try:
            sha, warnings, key = context(body.revision)
            if body.reuse_completed:
                previous = store.reusable(repository_id, key, warnings)
                if previous:
                    return ScanReused(scan_id=previous, status='completed', reused=True, full_commit_hash=sha,
                                      status_url=f'/api/v2/scans/{previous}', result_url=f'/api/v2/scans/{previous}/result')
            scan_id = uuid4()
            status = ScanStatus(scan_id=scan_id, status='accepted', processed_files=0, warnings=warnings).model_dump(mode='json')
            store.reserve(scan_id, repository_id, sha, FEATURE_SCHEMA, canonical_hash(config.model_dump(mode='json')),
                          key, body.model_dump(mode='json'), config.model_dump(mode='json'), status)
            background.add_task(work, scan_id, sha, body, warnings)
            accepted = ScanAccepted(scan_id=scan_id, status='accepted', reused=False, full_commit_hash=sha,
                                    status_url=f'/api/v2/scans/{scan_id}')
            return JSONResponse(status_code=202, content=accepted.model_dump(mode='json'))
        except ExtractionError as exc:
            return fail(exc.code, str(exc), 409 if exc.code == 'SCAN_BUSY' else 422)

    @app.get('/api/v2/scans/{scan_id}')
    def status(scan_id: str):
        row = store.get(scan_id, repository_id)
        return row['status'] if row else fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)

    @app.get('/api/v2/scans/{scan_id}/result')
    def result(scan_id: str):
        row = store.get(scan_id, repository_id)
        if row is None:
            return fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)
        if row['status']['status'] != 'completed':
            return fail('RESULT_NOT_READY', 'This scan has no completed report.', 409)
        return row['result']

    @app.get('/api/v2/scans/{scan_id}/functions')
    def functions(scan_id: str):
        row = store.get(scan_id, repository_id)
        if row is None:
            return fail('SCAN_NOT_FOUND', 'The scan does not exist for this repository.', 404)
        if row['status']['status'] != 'completed':
            return fail('RESULT_NOT_READY', 'This scan has no completed report.', 409)
        report = row['result']
        files = report['files']
        parsed = sum(f['function_analysis_status'] == 'completed' for f in files)
        skipped = sum(f['function_analysis_status'] == 'skipped' for f in files)
        failed = len(files) - parsed - skipped
        items = [function for f in files for function in f['functions']]
        page = dict(scan_id=scan_id, full_commit_hash=report['full_commit_hash'],
                    function_analysis_status='completed' if parsed == len(files) else 'partial' if parsed else 'failed',
                    attempted_files=len(files), parsed_files=parsed, syntax_error_files=failed, skipped_files=skipped,
                    total_functions=len(items), items=items, next_cursor=None, warnings=report['warnings'])
        # Strict shared model accepts UUID values through its JSON boundary.
        import json
        return FunctionPage.model_validate_json(json.dumps(page)).model_dump(mode='json')

    return app


def main():
    import uvicorn
    parser = argparse.ArgumentParser(description='GIRA Sprint 2 service (v2 plus legacy v1)')
    parser.add_argument('--repository', type=Path, required=True)
    parser.add_argument('--database', type=Path)
    parser.add_argument('--config', type=Path)
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    config = ExtractionConfig.model_validate_json(args.config.read_text(encoding='utf-8')) if args.config else ExtractionConfig()
    app = create_app(args.repository, os.environ.get('GIRA_SESSION_TOKEN', ''), args.database, config)
    uvicorn.run(app, host='127.0.0.1', port=args.port)


if __name__ == '__main__':
    main()
