"""SQLite metadata and atomic publication of completed Sprint 2 reports."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import sqlite3

from backend.extraction import ExtractionError


def without_legacy_fields(result):
    # Scans stored before risk_score was removed carry "risk_score": null on every file; drop it so the current
    # contracts (extra="forbid") still accept those reports.
    for item in result.get('files') or ():
        if isinstance(item, dict):
            item.pop('risk_score', None)
    return result


def outside_repository(path: Path, repository: Path) -> Path:
    path = path.expanduser().resolve()
    if path == repository.resolve() or repository.resolve() in path.parents:
        raise ValueError('Reports and SQLite must be stored outside the analyzed repository')
    return path


@contextmanager
def database_owner(path: Path):
    """One service owns a database; OS releases this lock even after a crash."""
    lockpath = Path(str(path) + '.lock')
    lockpath.parent.mkdir(parents=True, exist_ok=True)
    with lockpath.open('a+b') as stream:
        stream.seek(0, 2)
        if stream.tell() == 0:
            stream.write(b'0')
            stream.flush()
        stream.seek(0)
        try:
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise RuntimeError('Another GIRA service is using this SQLite database') from exc
        try:
            yield
        finally:
            stream.seek(0)
            if os.name == 'nt':
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(stream.fileno(), fcntl.LOCK_UN)


class ScanStore:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def initialize(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            version = db.execute('PRAGMA user_version').fetchone()[0]
            if version not in (0, 1, 2):
                raise RuntimeError(f'Unsupported GIRA database migration version: {version}')
            db.executescript('''
                CREATE TABLE IF NOT EXISTS scans (
                    scan_id TEXT PRIMARY KEY,
                    repository_id TEXT NOT NULL,
                    full_commit_hash TEXT NOT NULL,
                    feature_schema_version TEXT NOT NULL,
                    configuration_hash TEXT NOT NULL,
                    cache_key TEXT NOT NULL,
                    request_json TEXT NOT NULL,
                    configuration_json TEXT NOT NULL,
                    status_json TEXT NOT NULL,
                    result_json TEXT,
                    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
                );
                CREATE INDEX IF NOT EXISTS scans_cache ON scans(repository_id, cache_key);
                CREATE TABLE IF NOT EXISTS bugfix_labels (
                    repository_id TEXT NOT NULL,
                    commit_sha TEXT NOT NULL,
                    label TEXT NOT NULL CHECK (label IN ('bugfix','not_bugfix')),
                    labeler_login TEXT NOT NULL,
                    permission TEXT NOT NULL,
                    github_repository TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
                    PRIMARY KEY (repository_id, commit_sha)
                );
                CREATE TABLE IF NOT EXISTS bugfix_label_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    repository_id TEXT NOT NULL,
                    commit_sha TEXT NOT NULL,
                    label TEXT,
                    labeler_login TEXT NOT NULL,
                    permission TEXT NOT NULL,
                    github_repository TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
                );
                PRAGMA user_version=2;
            ''')

    def recover_interrupted(self):
        with self.connect() as db:
            for row in db.execute('SELECT scan_id, status_json FROM scans').fetchall():
                status = json.loads(row['status_json'])
                if status['status'] in ('accepted', 'running'):
                    status.update(status='failed', phase='interrupted', error={
                        'code': 'SCAN_INTERRUPTED', 'message': 'The service stopped before this scan completed. Start a new scan.',
                        'retryable': True, 'request_id': None, 'details': {}})
                    db.execute('UPDATE scans SET status_json=? WHERE scan_id=?', (json.dumps(status), row['scan_id']))

    def reserve(self, scan_id, repository_id, sha, schema, config_hash, cache_key, request, config, status):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            statuses = db.execute('SELECT status_json FROM scans WHERE repository_id=?', (str(repository_id),)).fetchall()
            if any(json.loads(row[0])['status'] in ('accepted', 'running') for row in statuses):
                raise ExtractionError('SCAN_BUSY', 'One scan is already running for this repository.')
            db.execute('''INSERT INTO scans(scan_id,repository_id,full_commit_hash,feature_schema_version,
                          configuration_hash,cache_key,request_json,configuration_json,status_json)
                          VALUES (?,?,?,?,?,?,?,?,?)''',
                       (str(scan_id), str(repository_id), sha, schema, config_hash, cache_key,
                        json.dumps(request), json.dumps(config), json.dumps(status)))

    def update(self, scan_id, status, result=None):
        with self.connect() as db:
            if result is None:
                db.execute('UPDATE scans SET status_json=? WHERE scan_id=?', (json.dumps(status), str(scan_id)))
            else:
                db.execute('UPDATE scans SET status_json=?,result_json=? WHERE scan_id=?',
                           (json.dumps(status), json.dumps(result), str(scan_id)))

    def get(self, scan_id, repository_id):
        with self.connect() as db:
            row = db.execute('SELECT * FROM scans WHERE scan_id=? AND repository_id=?',
                             (str(scan_id), str(repository_id))).fetchone()
        if row is None:
            return None
        return {**dict(row), 'status': json.loads(row['status_json']),
                'result': without_legacy_fields(json.loads(row['result_json'])) if row['result_json'] else None,
                'request': json.loads(row['request_json'])}

    def reusable(self, repository_id, cache_key, warnings):
        with self.connect() as db:
            rows = db.execute('SELECT scan_id,status_json FROM scans WHERE repository_id=? AND cache_key=? AND result_json IS NOT NULL ORDER BY created_at DESC',
                              (str(repository_id), cache_key)).fetchall()
        for row in rows:
            status = json.loads(row['status_json'])
            # Dynamic workspace warnings must still describe the current invocation.
            old_dirty = any(w['code'] == 'DIRTY_WORKING_TREE' for w in status['warnings'])
            new_dirty = any(w['code'] == 'DIRTY_WORKING_TREE' for w in warnings)
            if status['status'] == 'completed' and old_dirty == new_dirty:
                return row['scan_id']
        return None

    def labels(self, repository_id):
        with self.connect() as db:
            rows = db.execute('SELECT commit_sha,label,labeler_login,permission,updated_at FROM bugfix_labels '
                              'WHERE repository_id=?', (str(repository_id),)).fetchall()
        return {row['commit_sha']: dict(row) for row in rows}

    def set_label(self, repository_id, commit, label, login, permission, github_repository):
        """Upsert (label) or clear (label=None) one commit label; every change is appended to the audit log."""
        with self.connect() as db:
            if label is None:
                db.execute('DELETE FROM bugfix_labels WHERE repository_id=? AND commit_sha=?', (str(repository_id), commit))
            else:
                db.execute('''INSERT INTO bugfix_labels(repository_id,commit_sha,label,labeler_login,permission,github_repository)
                              VALUES (?,?,?,?,?,?) ON CONFLICT(repository_id,commit_sha) DO UPDATE SET
                              label=excluded.label, labeler_login=excluded.labeler_login, permission=excluded.permission,
                              github_repository=excluded.github_repository,
                              updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')''',
                           (str(repository_id), commit, label, login, permission, github_repository))
            db.execute('''INSERT INTO bugfix_label_events(repository_id,commit_sha,label,labeler_login,permission,github_repository)
                          VALUES (?,?,?,?,?,?)''', (str(repository_id), commit, label, login, permission, github_repository))
