"""Leaked secrets in the files of a scanned commit (secret-patterns-v1).

Looks for credentials that are often committed by mistake, especially in AI-generated code: provider API keys
(OpenAI, Anthropic, AWS, GitHub, Google, Stripe, Slack, Hugging Face...), private keys, database URLs with a password,
committed .env files and string literals assigned to names such as api_key or client_secret.

The secret value itself never leaves this module: a finding has the file, line, kind and a masked hint only.
Every file of the commit is read (not only Python), up to the size limits below. Findings are advisory: a fake key
in a test can match, and a secret with an unknown format can be missed. Only the scanned commit is checked; a secret
removed in a later commit is still in the Git history and must be revoked.
"""
import math
import re

POLICY = 'secret-patterns-v1'
MAX_FILE_BYTES = 512 * 1024
MAX_ITEMS = 2000
IGNORE_MARKERS = ('pragma: allowlist secret', 'gira: ignore-secret')
BINARY_SUFFIXES = {'.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.webp', '.pdf', '.zip', '.gz', '.tgz', '.bz2', '.xz',
                   '.7z', '.rar', '.jar', '.whl', '.egg', '.exe', '.dll', '.so', '.dylib', '.pyc', '.pyo', '.class',
                   '.woff', '.woff2', '.ttf', '.otf', '.eot', '.mp3', '.mp4', '.mov', '.avi', '.wav', '.ogg', '.sqlite',
                   '.sqlite3', '.db', '.npy', '.npz', '.pkl', '.joblib', '.parquet', '.h5', '.onnx', '.pt', '.bin'}
LOCK_FILES = {'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'poetry.lock', 'pipfile.lock', 'uv.lock', 'cargo.lock'}

# (kind, label, severity, regex). The secret is group 'value' when present, otherwise the whole match.
PROVIDERS = [
    ('PRIVATE_KEY', 'Private key', 'high',
     re.compile(r'-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----')),
    ('ANTHROPIC_API_KEY', 'Anthropic API key', 'high', re.compile(r'(?<![\w-])(?P<value>sk-ant-[A-Za-z0-9_-]{32,})')),
    ('OPENAI_API_KEY', 'OpenAI API key', 'high',
     re.compile(r'(?<![\w-])(?P<value>sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,})')),
    ('AWS_ACCESS_KEY_ID', 'AWS access key ID', 'high', re.compile(r'(?<![A-Z0-9])(?P<value>(?:AKIA|ASIA)[0-9A-Z]{16})(?![A-Z0-9])')),
    ('GITHUB_TOKEN', 'GitHub token', 'high',
     re.compile(r'(?<!\w)(?P<value>gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{60,255})')),
    ('GOOGLE_API_KEY', 'Google API key', 'high', re.compile(r'(?<![\w-])(?P<value>AIza[0-9A-Za-z_-]{35})(?![\w-])')),
    ('STRIPE_SECRET_KEY', 'Stripe secret key', 'high', re.compile(r'(?<!\w)(?P<value>(?:sk|rk)_live_[0-9A-Za-z]{24,})')),
    ('SLACK_TOKEN', 'Slack token', 'high', re.compile(r'(?<![\w-])(?P<value>xox[baprs]-[0-9A-Za-z-]{10,})')),
    ('SLACK_WEBHOOK', 'Slack webhook URL', 'high',
     re.compile(r'(?P<value>https://hooks\.slack\.com/services/T[0-9A-Z]+/B[0-9A-Z]+/[0-9A-Za-z]{20,})')),
    ('HUGGINGFACE_TOKEN', 'Hugging Face token', 'high', re.compile(r'(?<!\w)(?P<value>hf_[A-Za-z]{34,})(?!\w)')),
    ('DATABASE_URL_PASSWORD', 'Database URL with a password', 'high',
     re.compile(r'(?i)\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql)'
                r'(?:\+\w+)?://[^:@/\s"\']+:(?P<value>[^@/\s"\']{3,})@')),
]
SECRET_NAME = r'(?:api[_-]?key|apikey|secret[_-]?key|client[_-]?secret|secret|access[_-]?key|private[_-]?key|' \
              r'auth[_-]?token|access[_-]?token|token|passw(?:or)?d|pwd)'
# The lookbehind starts a match only at the beginning of a word: the same matches, without trying every position of a
# long hex or base64 line (3 minutes for a 512 KB file, and `re` holds the GIL meanwhile).
ASSIGNMENT = re.compile(r'(?i)(?<![\w.-])(?P<name>[\w.-]*' + SECRET_NAME + r')["\']?\s*(?::=|=|:)\s*[rbuf]?(?P<q>["\'])(?P<value>[^"\'\s]{8,200})(?P=q)')
ENV_LINE = re.compile(r'^\s*(?:export\s+)?(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?P<value>.*?)\s*$')
PLACEHOLDER = re.compile(r'(?i)(x{4,}|\*{3,}|\.\.\.|<[^>]*>|\$\{|\{\{|%\(|^your|your[_-]|example|sample|placeholder|changeme|'
                         r'change[_-]me|dummy|demo|fake|mock|redacted|replace|insert|todo|none|null|^test|^env\(|getenv|environ)')
SECRET_ENV_NAME = re.compile(r'(?i)(key|secret|token|passw|pwd|credential|private|auth|dsn|database_url|conn)')


def masked(value, prefix=False):
    """A hint without the secret: a provider key keeps its public 4-character type prefix (sk-p, AKIA), nothing else."""
    return f'{value[:4]}…({len(value)} chars)' if prefix and len(value) >= 12 else f'…({len(value)} chars)'


def entropy(value):
    counts = {char: value.count(char) for char in set(value)}
    return -sum(n / len(value) * math.log2(n / len(value)) for n in counts.values())


def test_path(path):
    parts = path.lower().split('/')
    return bool({'test', 'tests', 'testing', 'fixtures', '__tests__', 'spec'}.intersection(parts[:-1])) or \
        parts[-1].startswith('test_') or parts[-1].endswith(('_test.py', '.test.js', '.test.ts', '.spec.ts', '.spec.js')) or \
        parts[-1] == 'conftest.py'


def env_file(path):
    name = path.rsplit('/', 1)[-1].lower()
    return (name == '.env' or name.startswith('.env.') or name.endswith('.env')) and \
        not name.endswith(('.example', '.sample', '.template', '.dist', '.defaults'))


def skipped(path, size):
    name = path.rsplit('/', 1)[-1].lower()
    if name in LOCK_FILES or name.endswith(('.min.js', '.map')):
        return 'LOCK_OR_GENERATED'
    if '.' + name.rsplit('.', 1)[-1] in BINARY_SUFFIXES and '.' in name:
        return 'BINARY'
    if size > MAX_FILE_BYTES:
        return 'TOO_LARGE'
    return None


def _plausible(value):
    """A generic secret looks random: no placeholder word and at least two of lower case, upper case and digits
    ("demo-session-token" or "local_dev_secret" are phrases, not keys)."""
    classes = sum(bool(re.search(pattern, value)) for pattern in ('[a-z]', '[A-Z]', '[0-9]'))
    return not PLACEHOLDER.search(value) and classes >= 2 and len(set(value)) >= 6 and entropy(value) >= 3.0


def scan_text(path, text):
    """Findings for one file; each has no secret value, only a masked hint."""
    found, is_env = [], env_file(path)
    for number, line in enumerate(text.splitlines(), 1):
        if len(line) > 4000 or any(marker in line for marker in IGNORE_MARKERS):
            continue
        taken = []  # spans already reported on this line
        for kind, label, severity, pattern in PROVIDERS:
            for match in pattern.finditer(line):
                value = match.group('value') if 'value' in pattern.groupindex else match.group(0)
                span = match.span('value') if 'value' in pattern.groupindex else match.span()
                if any(a < span[1] and span[0] < b for a, b in taken):
                    continue
                # Documentation keys (AKIAIOSFODNN7EXAMPLE), sk-xxxx... and ${PASSWORD} are not secrets.
                if kind != 'PRIVATE_KEY' and (PLACEHOLDER.search(value) or len(set(value)) < 6):
                    continue
                taken.append(span)
                found.append(dict(kind=kind, label=label, severity=severity, line=number,
                                  hint='key block' if kind == 'PRIVATE_KEY' else masked(value, kind != 'DATABASE_URL_PASSWORD')))
        if is_env:
            env = ENV_LINE.match(line)
            if env and not line.lstrip().startswith('#') and SECRET_ENV_NAME.search(env.group('name')):
                value = env.group('value').strip('"\'')
                if value and len(value) >= 8 and not PLACEHOLDER.search(value) and not taken:
                    found.append(dict(kind='ENV_FILE_SECRET', label=f'Secret in a committed .env file ({env.group("name")})',
                                      severity='high', line=number, hint=masked(value)))
            continue
        for match in ASSIGNMENT.finditer(line):
            span = match.span('value')
            value = match.group('value')
            if any(a < span[1] and span[0] < b for a, b in taken) or not _plausible(value):
                continue
            taken.append(span)
            found.append(dict(kind='HARDCODED_SECRET', label=f'Hard-coded secret ({match.group("name")[-40:]})',
                              severity='medium', line=number, hint=masked(value)))
    return [dict(path=path, test_file=test_path(path), **item) for item in found]


def secret_scan(files):
    """files: list of (path, size, raw bytes or None). Returns findings without any secret value."""
    items, scanned, skipped_files, env_files = [], 0, [], []
    for path, size, raw in files:
        reason = skipped(path, size)
        if reason is None and raw is None:
            reason = 'SOURCE_UNAVAILABLE'
        if reason is None and b'\0' in raw[:8192]:
            reason = 'BINARY'
        if reason:
            skipped_files.append(dict(path=path, reason=reason))
            continue
        scanned += 1
        if env_file(path):
            env_files.append(path)
        items.extend(scan_text(path, raw.decode('utf-8', 'replace')))
    order = {'high': 0, 'medium': 1}
    items.sort(key=lambda i: (order[i['severity']], i['test_file'], i['path'], i['line'], i['kind']))
    return dict(policy=POLICY, files_scanned=scanned, total=len(items), truncated=len(items) > MAX_ITEMS,
                summary={name: sum(1 for i in items if i['severity'] == name) for name in order},
                env_files=sorted(env_files), items=items[:MAX_ITEMS],
                skipped_files=sorted((s for s in skipped_files if s['reason'] != 'BINARY'), key=lambda s: s['path']))
