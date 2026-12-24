"""Pinned Git/source extraction for Sprint 2. No working-tree source is read."""
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import tempfile
import time

from backend.scan_history import _git_env
from backend.sprint2_contracts import (
    ExtractionConfig, ExtractionResult, FEATURE_NAMES, FEATURE_SCHEMA,
    EXTRACTOR_VERSION, feature_vector,
)
from backend.static_python import analyze_source


class ExtractionError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def canonical_hash(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()


def warning(code, message, path=None):
    actions = {
        'FUNCTION_PARSE_ERROR': 'Correct Python syntax at this snapshot or select another revision.',
        'SOURCE_RECURSION_LIMIT': 'Reduce source nesting or inspect the parser resource limit.',
        'SOURCE_PARSE_FAILURE': 'Inspect source validity and the recorded Python runtime.',
        'SOURCE_TOKENIZE_FAILURE': 'Inspect the source lines that could not be tokenized.',
        'SOURCE_ENCODING': 'Check the source encoding declaration and bytes.',
        'BLOB_TOO_LARGE': 'Review max_blob_bytes or exclude this source explicitly.',
        'BINARY_SOURCE': 'Choose a text Python source file.',
    }
    return dict(code=code, severity='warning', scope='file' if path else 'report',
                message=message, file_path=path, function_key=None,
                next_action=actions.get(code, 'Review the recorded extraction policy and data coverage.'))


_HISTORY_COMMANDS = frozenset({'diff-tree', 'log', 'diff', 'show'})
_NO_INDEX = os.path.join(tempfile.gettempdir(), 'gira-no-index-never-created')


class GitReader:
    def __init__(self, root: Path, config: ExtractionConfig):
        self.root = root.resolve()
        self.config = config
        self.deadline = time.monotonic() + config.timeout_seconds
        self.snapshot = None

    def run(self, *args: str, max_bytes=32 * 1024 * 1024, stdin: bytes | None = None) -> bytes:
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            raise ExtractionError('SCAN_TIMEOUT', 'Extraction exceeded its time budget.')
        env = _git_env()
        env.update(GIT_NO_REPLACE_OBJECTS='1', GIT_NO_LAZY_FETCH='1')
        env['GIT_GRAFT_FILE'] = os.devnull
        if args and args[0] in _HISTORY_COMMANDS:
            # Never let Git reuse checked-out files as blob content: a CRLF working tree (Git for
            # Windows default autocrlf=true) would otherwise turn unchanged lines into full rewrites.
            env['GIT_INDEX_FILE'] = _NO_INDEX
        if self.snapshot:
            env['GIT_ATTR_SOURCE'] = self.snapshot
        # The caller has explicitly bound this service to this canonical root.
        # Trust only that root for this Git invocation; never change global Git config.
        command = ['git', '-C', str(self.root), '-c', f'safe.directory={self.root.as_posix()}',
                   '-c', f'core.hooksPath={os.devnull}',
                   '-c', 'core.fsmonitor=false', '-c', 'core.pager=cat',
                   '-c', 'core.quotePath=false', '-c', 'diff.algorithm=myers',
                   '-c', f'core.attributesFile={os.devnull}', *args]
        if self.config.history_policy == 'first-parent-rename50-scoped-clock-v2':
            # Pin line-ending treatment across machines; otherwise a local or
            # system core.autocrlf setting can silently change Git numstat.
            command[3:3] = ['-c', 'core.autocrlf=false']
        # Spool output rather than loading an unbounded process pipe into memory.
        with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr, tempfile.TemporaryFile() as source:
            try:
                # Never let Git inherit our stdin: under --exit-with-parent a thread blocks reading that pipe, and on
                # Windows a child that inherits it hangs at start, so every Git-backed route timed out (0.5.3).
                # Input goes through a file, not a pipe: writing to a pipe is not covered by `timeout` on Windows.
                if stdin is not None:
                    source.write(stdin)
                    source.seek(0)
                result = subprocess.run(command, stdout=stdout, stderr=stderr, env=env, timeout=remaining,
                                        stdin=source if stdin is not None else subprocess.DEVNULL)
            except subprocess.TimeoutExpired as exc:
                raise ExtractionError('SCAN_TIMEOUT', 'Git exceeded the extraction time budget.') from exc
            except OSError as exc:
                raise ExtractionError('GIT_UNAVAILABLE', 'Git or the repository cannot be accessed.') from exc
            if result.returncode:
                raise ExtractionError('GIT_READ_FAILED', 'Git could not read the requested object or history.')
            if stdout.tell() > max_bytes:
                raise ExtractionError('OUTPUT_LIMIT', 'Git output exceeds the configured read limit.')
            stdout.seek(0)
            return stdout.read()

    def validate(self, revision):
        if not self.root.is_dir():
            raise ExtractionError('WORKSPACE_NOT_GIT', 'Choose an existing local Git root.')
        try:
            root = Path(os.fsdecode(self.run('rev-parse', '--show-toplevel').rstrip(b'\r\n'))).resolve()
        except ExtractionError as exc:
            raise ExtractionError('WORKSPACE_NOT_GIT', 'Choose a non-bare local Git root.') from exc
        if root != self.root:
            raise ExtractionError('REPOSITORY_MISMATCH', 'Choose the repository root, not a nested directory.')
        # Reuse the contract ref validator; no options, ranges or control characters.
        from backend.api_contracts import _REVISION
        if not isinstance(revision, str) or not _REVISION.fullmatch(revision) or '..' in revision:
            raise ExtractionError('REVISION_INVALID', 'Select a single valid commit or ref.')
        try:
            sha = self.run('rev-parse', '--verify', '--end-of-options', f'{revision}^{{commit}}').decode('ascii').strip()
        except ExtractionError as exc:
            raise ExtractionError('REVISION_INVALID', 'Revision does not exist; empty repositories need a commit.') from exc
        self.snapshot = sha
        return sha


def coauthor_emails(trailers: bytes) -> frozenset:
    """Emails from Co-authored-by trailers (e.g. GitHub squash merges of several authors)."""
    return frozenset(m.group(1).decode('utf-8', 'replace').strip().casefold()
                     for m in re.finditer(rb'<([^<>]+)>', trailers))


def side_commits(mainline: list[str], by_sha: dict) -> dict:
    """For each first-parent commit, the commits that it alone brought into the mainline.

    Walking the mainline oldest-first, a merge's side commits are those reachable from its
    non-first parents that no earlier mainline commit already contained. Each commit is
    visited once, so this is linear in the history size.
    """
    seen, side = set(), {}
    for commit in reversed(mainline):
        seen.add(commit)
        found, stack = [], list(by_sha[commit]['parents'][1:])
        while stack:
            current = stack.pop()
            if current in seen or current not in by_sha:
                continue
            seen.add(current)
            found.append(current)
            stack.extend(by_sha[current]['parents'])
        side[commit] = found
    return side


def touched_paths(reader, sha: str) -> dict:
    """Paths each non-merge commit changed relative to its parent (old and new names for renames)."""
    raw = reader.run('log', '-z', '--format=%x01%H', '--name-status', '-M50%',
                     '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', sha, '--')
    paths = {}
    for chunk in raw.split(b'\x01'):
        if not chunk:
            continue
        head, _, rest = chunk.partition(b'\0')
        tokens = rest.split(b'\0')
        names, i = set(), 0
        while i < len(tokens):
            status = tokens[i].lstrip(b'\n')
            i += 1
            if not status:
                continue
            count = 2 if status[:1] in (b'R', b'C') else 1
            names.update(tokens[i:i + count])
            i += count
        paths[head.decode('ascii').strip()] = names
    return paths


def change_authors(c: dict, change: dict, side: list, side_paths: dict, by_sha: dict) -> set:
    """Everyone who wrote the change a first-parent commit applied to one file.

    A merge commit's diff carries its side branch's work, so the people credited are the
    authors (and co-authors) of the side commits that touched the file, under its current or
    previous name. The merge author counts only when no side commit touched the file
    (for example a conflict resolution made in the merge itself).
    """
    names = {change['path'], change['oldpath']}
    people = set()
    for commit in side:
        if side_paths.get(commit, set()) & names:
            people.add(by_sha[commit]['author_email'])
            people |= by_sha[commit]['coauthors']
    if not people:
        people = {c['author_email'], *c['coauthors']}
    return people


def parse_changes(raw: bytes) -> list[dict]:
    """Parse git diff-tree --raw --numstat -z, including NUL rename paths."""
    tokens = raw.split(b'\0')
    changes = []
    stats = {}
    i = 0
    while i < len(tokens):
        token = tokens[i]
        i += 1
        if not token:
            continue
        if token.startswith(b':'):
            oldmode, newmode, oldoid, newoid, status = token[1:].split()
            oldpath = tokens[i]
            i += 1
            newpath = oldpath
            if status[:1] in (b'R', b'C'):
                newpath = tokens[i]
                i += 1
            changes.append(dict(oldpath=oldpath, path=newpath, status=status.decode('ascii'),
                                oldmode=oldmode, newmode=newmode))
        else:
            added, deleted, path = token.split(b'\t', 2)
            oldpath = path
            if not path:
                oldpath, path = tokens[i:i+2]
                i += 2
            stats[(oldpath, path)] = (int(added) if added.isdigit() else None,
                                      int(deleted) if deleted.isdigit() else None)
    for change in changes:
        change['added'], change['deleted'] = stats[(change['oldpath'], change['path'])]
    return changes


def runtime_metadata(reader):
    return {'python': platform.python_version(), 'git': reader.run('--version').decode().strip(),
            'implementation': platform.python_implementation()}


def extract(repository: Path, revision='HEAD', config: ExtractionConfig | None = None) -> ExtractionResult:
    config = config or ExtractionConfig()
    reader = GitReader(Path(repository), config)
    sha = reader.validate(revision)
    runtime = runtime_metadata(reader)
    warnings = []
    shallow = reader.run('rev-parse', '--is-shallow-repository').strip() == b'true'
    if shallow:
        warnings.append(warning('SHALLOW_HISTORY', 'History is truncated. History-derived features are unavailable; obtain full history and scan again.'))

    # Read all reachable metadata before filtering dates: timestamps need not be monotonic.
    raw = reader.run('log', f'--max-count={config.max_commits + 1}', '--topo-order', '-z',
                     '--format=%H%x1f%P%x1f%ct%x1f%at%x1f%ae%x1f%(trailers:key=Co-authored-by,valueonly,separator=%x1e)',
                     sha, '--')
    commits = []
    for record in raw.split(b'\0'):
        if not record.strip(b'\n'):
            continue
        oid, parents, committed, authored, email, trailers = record.strip(b'\n').split(b'\x1f', 5)
        commits.append(dict(commit=oid.decode('ascii'), parents=parents.decode('ascii').split(),
                            committed_at=int(committed), authored_at=int(authored),
                            author_email=email.decode('utf-8', 'replace').casefold(),
                            coauthors=coauthor_emails(trailers)))
    if len(commits) > config.max_commits:
        raise ExtractionError('HISTORY_LIMIT', 'Reachable history exceeds max_commits; increase the recorded limit or use a smaller repository.')
    by_sha = {c['commit']: c for c in commits}
    snapshot_time = by_sha[sha]['committed_at']
    lower = min(c['committed_at'] for c in commits)
    mainline = reader.run('rev-list', '--first-parent', sha, '--').decode('ascii').splitlines()
    mainline_set = set(mainline)
    scoped_clock = config.history_policy == 'first-parent-rename50-scoped-clock-v2'
    clock_skew = False
    for c in commits:
        c['on_first_parent'] = c['commit'] in mainline_set
        c['in_window'] = scoped_clock or c['committed_at'] <= snapshot_time
        if c['committed_at'] > snapshot_time or any(
                by_sha[p]['committed_at'] > c['committed_at'] for p in c['parents'] if p in by_sha):
            clock_skew = True
    if clock_skew:
        message = ('Commit timestamps are inconsistent; time features are missing only for affected file lineages.'
                   if scoped_clock else 'Commit timestamps are inconsistent; temporal history features are unavailable.')
        warnings.append(warning('NON_MONOTONIC_HISTORY', message))
    # Git ancestry determines availability. Under v2, unrelated clock skew does
    # not erase reliable counts for every file in the snapshot.
    complete = not shallow and (scoped_clock or not clock_skew)

    tree = reader.run('ls-tree', '-r', '-z', '--full-tree', sha)
    files = {}
    excluded = {name.casefold() for name in config.exclusions}
    for record in tree.split(b'\0'):
        if not record:
            continue
        meta, path_bytes = record.split(b'\t', 1)
        mode, kind, oid = meta.split()
        if not path_bytes.endswith(b'.py'):
            continue
        try:
            path = path_bytes.decode('utf-8')
        except UnicodeDecodeError:
            warnings.append(warning('NON_UTF8_PATH', 'A non-UTF-8 Python path was excluded.'))
            continue
        if mode not in (b'100644', b'100755') or kind != b'blob':
            warnings.append(warning('NON_REGULAR_SOURCE', 'Symlinks and submodules are not analyzed.', path))
            continue
        if any(part.casefold() in excluded for part in path.split('/')[:-1]):
            warnings.append(warning('EXCLUDED_PATH', 'Source excluded by the recorded directory policy.', path))
            continue
        if '\\' in path or ':' in path or any(ord(ch) < 32 for ch in path):
            warnings.append(warning('UNSUPPORTED_PATH', 'Source path cannot be represented safely in the shared report contract.'))
            continue
        files[path] = dict(blob_id=oid.decode('ascii'), path=path, changes=[], times=[], authors=set(),
                           added_lines=0, deleted_lines=0, touching_commits=0, history_reason=None)
    if len(files) > config.max_files:
        raise ExtractionError('FILE_LIMIT', 'Python file count exceeds max_files.')

    side = side_commits(mainline, by_sha)
    side_paths = touched_paths(reader, sha) if any(side.values()) else {}
    aliases = {path.encode('utf-8'): path for path in files}
    for commit_sha in mainline:
        c = by_sha[commit_sha]
        args = ['diff-tree', '--root', '-r', '--no-commit-id', '--raw', '--numstat', '-z',
                '--no-abbrev', '-M50%', '-l0', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all']
        args += [c['parents'][0], commit_sha] if c['parents'] else [commit_sha]
        args += ['--']
        changes = parse_changes(reader.run(*args))
        updates = []
        for change in changes:
            target = aliases.get(change['path'])
            if target is None or change['status'].startswith('D'):
                continue
            item = files[target]
            item['times'].append(c['committed_at'])
            item['changes'].append(dict(commit=commit_sha, path=change['path'].decode('utf-8', 'replace'),
                                        previous_path=change['oldpath'].decode('utf-8', 'replace') if change['status'].startswith('R') else None,
                                        status=change['status'], added_lines=change['added'], deleted_lines=change['deleted'],
                                        in_window=c['in_window']))
            if change['status'].startswith('T'):
                item['history_reason'] = 'HISTORY_TYPE_CHANGE'
            item['touching_commits'] += 1
            item['authors'] |= change_authors(c, change, side.get(commit_sha, ()), side_paths, by_sha)
            if change['added'] is None or change['deleted'] is None:
                item['history_reason'] = 'BINARY_DIFF'
            else:
                item['added_lines'] += change['added']
                item['deleted_lines'] += change['deleted']
            if change['status'].startswith('A'):
                updates.append((change['path'], None, target))  # stop at this incarnation's birth
            elif change['status'].startswith('R'):
                updates.append((change['path'], change['oldpath'], target))
        for path, _, _ in updates:
            aliases.pop(path, None)
        for _, oldpath, target in updates:
            if oldpath is not None:
                if oldpath in aliases and aliases[oldpath] != target:
                    files[target]['history_reason'] = 'AMBIGUOUS_RENAME'
                    files[aliases[oldpath]]['history_reason'] = 'AMBIGUOUS_RENAME'
                aliases[oldpath] = target

    results = []
    total_bytes = 0
    for path, item in sorted(files.items()):
        size = int(reader.run('cat-file', '-s', item['blob_id']).strip())
        total_bytes += size
        if total_bytes > config.max_total_blob_bytes:
            raise ExtractionError('SOURCE_LIMIT', 'Total source size exceeds max_total_blob_bytes.')
        if size > config.max_blob_bytes:
            static = dict(loc=None, executable_loc=None, executable_loc_reason='BLOB_TOO_LARGE',
                          functions=[], reason='BLOB_TOO_LARGE', status='skipped')
        else:
            raw_source = reader.run('cat-file', 'blob', item['blob_id'], max_bytes=config.max_blob_bytes)
            static = analyze_source(raw_source, path, sha)
        if static['reason']:
            warnings.append(warning(static['reason'], 'Static analysis is incomplete for this source file.', path))
        if static.get('executable_loc_reason') == 'SOURCE_TOKENIZE_FAILURE':
            warnings.append(warning('SOURCE_TOKENIZE_FAILURE', 'Executable LOC could not be counted for this source file.', path))
        history_reason = ('SHALLOW_HISTORY' if shallow else
                          'NON_MONOTONIC_HISTORY' if clock_skew and not scoped_clock else
                          item['history_reason'])
        if not item['times'] and not history_reason:
            history_reason = 'MISSING_FILE_HISTORY'
        temporal_reason = history_reason
        if scoped_clock and not history_reason and (
                any(stamp > snapshot_time for stamp in item['times']) or
                any(older > newer for newer, older in zip(item['times'], item['times'][1:]))):
            temporal_reason = 'NON_MONOTONIC_FILE_HISTORY'
        if item['history_reason']:
            warnings.append(warning(item['history_reason'], 'Historical metrics cannot be established for this file.', path))
        values = {name: None for name in FEATURE_NAMES}
        missing = {}
        if not history_reason:
            values.update(added_lines=item['added_lines'], deleted_lines=item['deleted_lines'],
                          churn=item['added_lines'] + item['deleted_lines'], touching_commits=item['touching_commits'],
                          contributor_count=len(item['authors']))
        if not temporal_reason:
            values.update(change_frequency=item['touching_commits'] / max((snapshot_time - min(item['times'])) / 86400, 1),
                          file_age_days=(snapshot_time - min(item['times'])) / 86400,
                          recency_days=(snapshot_time - max(item['times'])) / 86400)
        for name in ('added_lines', 'deleted_lines', 'churn', 'touching_commits', 'contributor_count'):
            if history_reason:
                missing[name] = history_reason
        for name in ('change_frequency', 'file_age_days', 'recency_days'):
            if temporal_reason:
                missing[name] = temporal_reason
        values['loc'] = static['loc']
        if static['loc'] is None:
            missing['loc'] = static['reason']
        values['executable_loc'] = static['executable_loc']
        if static['executable_loc'] is None:
            missing['executable_loc'] = static.get('executable_loc_reason') or static['reason'] or 'SOURCE_TOKENIZE_FAILURE'
        if static['executable_loc'] == 0:
            missing['relative_churn'] = 'ZERO_EXECUTABLE_LOC'
        elif history_reason:
            missing['relative_churn'] = history_reason
        elif static['executable_loc'] is None:
            missing['relative_churn'] = missing['executable_loc']
        else:
            # M1-inspired file adaptation: Git's added side includes replacement lines,
            # divided by executable LOC in this file at the pinned snapshot.
            values['relative_churn'] = values['added_lines'] / static['executable_loc']
        if static['status'] == 'completed':
            values['function_count'] = len(static['functions'])
            if static['functions']:
                values['max_complexity'] = max(f['raw_complexity'] for f in static['functions'])
            else:
                missing['max_complexity'] = 'NO_FUNCTIONS'
        else:
            missing.update(function_count=static['reason'], max_complexity=static['reason'])
        results.append(dict(path=path, blob_id=item['blob_id'], **values, missing_flags=missing,
                            function_analysis_status=static['status'], functions=static['functions'], changes=item['changes']))
    return ExtractionResult(full_commit_hash=sha, snapshot_timestamp=snapshot_time, window_start_timestamp=lower,
                            configuration=config, configuration_hash=canonical_hash(config.model_dump(mode='json')),
                            runtime=runtime, history_complete=complete, commits=sorted(({k: v for k, v in c.items() if k != 'coauthors'} for c in commits), key=lambda c: c['commit']),
                            files=results, warnings=warnings)


def dataset_rows(result: ExtractionResult) -> list[dict]:
    """Offline training inputs; labels are deliberately supplied by a separate audited pipeline."""
    return [dict(full_commit_hash=result.full_commit_hash, path=file.path,
                 feature_schema_version=result.feature_schema_version, configuration_hash=result.configuration_hash,
                 features=feature_vector(file), missing_flags=file.missing_flags) for file in result.files]


def cache_identity(repository_id, sha, config, runtime, history_state):
    return canonical_hash(dict(repository_id=str(repository_id), sha=sha, config=config.model_dump(mode='json'),
                               feature_schema=FEATURE_SCHEMA, extractor=EXTRACTOR_VERSION,
                               runtime=runtime, history_state=history_state))
