"""Security warnings for the Python files of a completed scan, found by Bandit (static analysis).

Bandit parses the source into an AST and matches known insecure patterns (eval, shell=True, hard-coded passwords,
pickle, weak hashes...). It never runs the scanned code. Results are advisory: Bandit reports possible problems,
including false positives, and finds no logic bugs. They are not part of any ranking or probability.
"""
from importlib import metadata
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

POLICY = 'bandit-v1'
STATUS = 'advisory_not_validated'
SEVERITIES = ('high', 'medium', 'low')
MAX_ITEMS = 5000
TEST_DIRS = {'test', 'tests', 'testing'}
RULE_ID = re.compile(r'B\d{3}')
DOCS = 'https://bandit.readthedocs.io/'


class SecurityScanError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def bandit_version():
    try:
        return metadata.version('bandit')
    except metadata.PackageNotFoundError:
        return None


def test_file(path):
    parts = path.split('/')
    return bool(TEST_DIRS.intersection(parts[:-1])) or parts[-1].startswith('test_') or \
        parts[-1].endswith('_test.py') or parts[-1] == 'conftest.py'


def _item(raw, path):
    severity, confidence = str(raw.get('issue_severity', '')).lower(), str(raw.get('issue_confidence', '')).lower()
    rule = str(raw.get('test_id', ''))
    line = raw.get('line_number')
    if severity not in SEVERITIES or confidence not in SEVERITIES or not RULE_ID.fullmatch(rule) or \
            not isinstance(line, int) or line < 1:
        return None
    lines = [n for n in raw.get('line_range') or [] if isinstance(n, int) and n >= line]
    cwe = raw.get('issue_cwe') or {}
    info = raw.get('more_info')
    return dict(path=path, line=line, end_line=max(lines, default=line), rule_id=rule,
                rule_name=str(raw.get('test_name', ''))[:100], severity=severity, confidence=confidence,
                message=str(raw.get('issue_text', ''))[:1000],
                cwe=cwe.get('id') if isinstance(cwe.get('id'), int) and cwe.get('id') > 0 else None,
                more_info=info if isinstance(info, str) and info.startswith(DOCS) and len(info) <= 300 else None,
                test_file=test_file(path))


def security_scan(sources, *, timeout=180, runner=subprocess.run):
    """sources: path -> raw bytes of the pinned Python blob (Bandit honours its coding cookie), or None."""
    version = bandit_version()
    if version is None:
        raise SecurityScanError('BANDIT_NOT_INSTALLED', 'Bandit is not installed in the backend environment; '
                                'restart the backend from the updated extension.')
    unavailable = [dict(path=path, reason='SOURCE_UNAVAILABLE') for path, text in sources.items() if text is None]
    readable = [(path, text) for path, text in sources.items() if text is not None]
    items, failed = [], set()
    if readable:
        with tempfile.TemporaryDirectory(prefix='gira-bandit-') as folder:
            # Neutral file names: no repository path reaches the file system, so no traversal or long-path issues.
            names = {}
            for index, (path, text) in enumerate(readable):
                name = f'f{index:06d}.py'
                (Path(folder) / name).write_bytes(text)
                names[name] = path
            report = Path(folder) / 'report.json'
            try:
                done = runner([sys.executable, '-m', 'bandit', '-r', folder, '-f', 'json', '-o', str(report), '-q'],
                              stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout)
            except subprocess.TimeoutExpired:
                raise SecurityScanError('SECURITY_TIMEOUT', 'The security scan took too long.') from None
            if done.returncode not in (0, 1) or not report.is_file():  # 1 = issues found
                raise SecurityScanError('SECURITY_FAILED', 'Bandit could not complete the security scan.')
            try:
                payload = json.loads(report.read_text(encoding='utf-8'))
            except ValueError:
                raise SecurityScanError('SECURITY_FAILED', 'Bandit returned an unreadable report.') from None
        for error in payload.get('errors') or []:
            path = names.get(Path(str(error.get('filename', ''))).name)
            if path:
                failed.add(path)
        for raw in payload.get('results') or []:
            path = names.get(Path(str(raw.get('filename', ''))).name)
            item = _item(raw, path) if path else None
            if item:
                items.append(item)
    unavailable += [dict(path=path, reason='PARSE_FAILED') for path in sorted(failed)]
    order = {name: index for index, name in enumerate(SEVERITIES)}
    items.sort(key=lambda i: (order[i['severity']], order[i['confidence']], i['path'], i['line'], i['rule_id']))
    summary = {name: sum(1 for i in items if i['severity'] == name) for name in SEVERITIES}
    return dict(status=STATUS, policy=POLICY, tool=dict(name='bandit', version=version),
                files_scanned=len(readable) - len(failed), summary=summary, total=len(items),
                truncated=len(items) > MAX_ITEMS, items=items[:MAX_ITEMS],
                unavailable_files=sorted(unavailable, key=lambda u: u['path']))
