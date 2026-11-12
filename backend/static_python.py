"""Static source analysis. Never imports or executes repository code."""
import ast
from collections import Counter
import io
import tokenize

from backend.sprint2_contracts import FUNCTION_POLICY


def _executable_loc(source: str) -> int | None:
    """Count source lines containing code tokens, excluding blank/comment-only lines."""
    ignored = {
        tokenize.NL, tokenize.NEWLINE, tokenize.INDENT, tokenize.DEDENT,
        tokenize.COMMENT, tokenize.ENDMARKER,
    }
    lines = set()
    try:
        for token in tokenize.generate_tokens(io.StringIO(source).readline):
            if token.type not in ignored:
                lines.update(range(token.start[0], token.end[0] + 1))
    except (tokenize.TokenError, IndentationError, SyntaxError):
        return None
    return len(lines)


class Decisions(ast.NodeVisitor):
    def __init__(self):
        self.value = 1

    # Nested scopes are measured independently, not in the enclosing function.
    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        pass

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        pass

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        pass

    def visit_Lambda(self, node: ast.Lambda) -> None:
        pass

    def generic_visit(self, node):
        if isinstance(node, (ast.If, ast.IfExp, ast.For, ast.AsyncFor, ast.While, ast.ExceptHandler, ast.Assert)):
            self.value += 1
        elif isinstance(node, ast.BoolOp):
            self.value += len(node.values) - 1
        elif isinstance(node, ast.comprehension):
            self.value += 1 + len(node.ifs)
        elif isinstance(node, ast.match_case):
            wildcard = isinstance(node.pattern, ast.MatchAs) and node.pattern.pattern is None
            self.value += int(not wildcard) + int(node.guard is not None)
        super().generic_visit(node)


def analyze_source(raw: bytes, path: str, sha: str) -> dict:
    if b'\x00' in raw:
        return {'loc': None, 'executable_loc': None, 'executable_loc_reason': 'BINARY_SOURCE',
                'functions': [], 'reason': 'BINARY_SOURCE', 'status': 'skipped'}
    try:
        encoding, _ = tokenize.detect_encoding(io.BytesIO(raw).readline)
        source = raw.decode(encoding)
    except (UnicodeError, SyntaxError, LookupError):
        return {'loc': None, 'executable_loc': None, 'executable_loc_reason': 'SOURCE_ENCODING',
                'functions': [], 'reason': 'SOURCE_ENCODING', 'status': 'skipped'}
    loc = len(source.splitlines())
    executable_lines = _executable_loc(source)
    executable_loc_reason = None if executable_lines is not None else 'SOURCE_TOKENIZE_FAILURE'
    try:
        tree = ast.parse(source, filename=path)
    except SyntaxError:
        return {'loc': loc, 'executable_loc': executable_lines, 'executable_loc_reason': executable_loc_reason,
                'functions': [], 'reason': 'FUNCTION_PARSE_ERROR', 'status': 'failed'}
    except (ValueError, RecursionError) as exc:
        reason = 'SOURCE_RECURSION_LIMIT' if isinstance(exc, RecursionError) else 'SOURCE_PARSE_FAILURE'
        return {'loc': loc, 'executable_loc': executable_lines, 'executable_loc_reason': executable_loc_reason,
                'functions': [], 'reason': reason, 'status': 'failed'}
    functions = []
    occurrences = Counter()

    def walk(node, scope):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            name = '.'.join((*scope, node.name))
            occurrences[name] += 1
            metric = Decisions()
            for statement in node.body:
                metric.visit(statement)
            functions.append({
                'file_path': path, 'qualified_name': name,
                'definition_index': occurrences[name], 'start_line': node.lineno,
                'end_line': node.end_lineno, 'raw_complexity': metric.value,
                'priority_percentile': None, 'eligibility': 'eligible', 'reason': None,
                'function_policy_version': FUNCTION_POLICY,
                'evidence': [{'name': 'raw_complexity', 'value': metric.value,
                              'unit': 'decision_count_plus_one', 'definition_version': FUNCTION_POLICY,
                              'source_kind': 'static_analysis', 'source_revision': sha, 'window': None}],
            })
            for child in node.body:
                walk(child, (*scope, node.name, '<locals>'))
        elif isinstance(node, ast.ClassDef):
            for child in node.body:
                walk(child, (*scope, node.name))
        else:
            for child in ast.iter_child_nodes(node):
                walk(child, scope)

    try:
        walk(tree, ())
    except RecursionError:
        return {'loc': loc, 'executable_loc': executable_lines, 'executable_loc_reason': executable_loc_reason,
                'functions': [], 'reason': 'SOURCE_RECURSION_LIMIT', 'status': 'failed'}
    functions.sort(key=lambda f: (f['start_line'], f['qualified_name'], f['definition_index']))
    return {'loc': loc, 'executable_loc': executable_lines, 'executable_loc_reason': executable_loc_reason,
            'functions': functions, 'reason': None, 'status': 'completed'}
