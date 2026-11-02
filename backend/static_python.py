"""Static source analysis. Never imports or executes repository code."""
import ast
from collections import Counter
import io
import tokenize

from backend.sprint2_contracts import FUNCTION_POLICY


class Decisions(ast.NodeVisitor):
    def __init__(self):
        self.value = 1

    def visit_FunctionDef(self, node):
        pass  # nested scopes are measured independently

    visit_AsyncFunctionDef = visit_FunctionDef
    visit_ClassDef = visit_FunctionDef
    visit_Lambda = visit_FunctionDef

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
        return {'loc': None, 'functions': [], 'reason': 'BINARY_SOURCE', 'status': 'skipped'}
    try:
        encoding, _ = tokenize.detect_encoding(io.BytesIO(raw).readline)
        source = raw.decode(encoding)
    except (UnicodeError, SyntaxError, LookupError):
        return {'loc': None, 'functions': [], 'reason': 'SOURCE_ENCODING', 'status': 'skipped'}
    loc = len(source.splitlines())
    try:
        tree = ast.parse(source, filename=path)
    except SyntaxError:
        return {'loc': loc, 'functions': [], 'reason': 'FUNCTION_PARSE_ERROR', 'status': 'failed'}
    except (ValueError, RecursionError) as exc:
        reason = 'SOURCE_RECURSION_LIMIT' if isinstance(exc, RecursionError) else 'SOURCE_PARSE_FAILURE'
        return {'loc': loc, 'functions': [], 'reason': reason, 'status': 'failed'}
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
        return {'loc': loc, 'functions': [], 'reason': 'SOURCE_RECURSION_LIMIT', 'status': 'failed'}
    functions.sort(key=lambda f: (f['start_line'], f['qualified_name'], f['definition_index']))
    return {'loc': loc, 'functions': functions, 'reason': None, 'status': 'completed'}
