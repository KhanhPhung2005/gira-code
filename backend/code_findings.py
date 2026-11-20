"""Snapshot-only findings. Static review hints are separate from file ML scores."""
import ast
import platform


def code_findings(content, functions, complexity_threshold=15, filename='<snapshot>'):
    lines = content.splitlines() or ['']
    try:
        # Compile validates syntax (including return outside a function); never execute.
        compile(content, filename, 'exec', dont_inherit=True)
    except SyntaxError as exc:
        line = min(max(exc.lineno or 1, 1), len(lines))
        return [dict(rule_id='GIRA_SYNTAX_ERROR', severity='error', start_line=line,
                     end_line=line, message=f'Python {platform.python_version()}: {exc.msg}',
                     source='gira-python-syntax', confirmed_syntax_error=True)]
    tree = ast.parse(content, filename=filename)
    items = []
    # Only an unconditional terminator in the SAME statement block is used.
    # Do not infer that code after an if/try/loop is unreachable.
    for node in ast.walk(tree):
        for _, block in ast.iter_fields(node):
            if not isinstance(block, list) or not block or not all(isinstance(x, ast.stmt) for x in block):
                continue
            for index, statement in enumerate(block[:-1]):
                if isinstance(statement, (ast.Return, ast.Raise)):
                    items.append(dict(rule_id='GIRA_UNREACHABLE_CODE', severity='warning',
                        start_line=block[index + 1].lineno, end_line=block[-1].end_lineno,
                        message=f'Code cannot run after unconditional {type(statement).__name__.lower()} at line {statement.lineno}. Review the early exit and intended logic.',
                        source='gira-python-control-flow', confirmed_syntax_error=False,
                        terminator_line=statement.lineno))
                    break
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith('test_'):
            for child in node.body:
                if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)) and child.name.startswith('test_'):
                    items.append(dict(rule_id='GIRA_NESTED_TEST', severity='warning',
                        start_line=child.lineno, end_line=child.end_lineno,
                        message=f'{child.name} is nested inside {node.name}. Pytest will not collect it as an independent test; consider moving it to module/class scope.',
                        source='gira-python-test-structure', confirmed_syntax_error=False))

    for fn in functions:
        complexity = fn.get('raw_complexity')
        if complexity is not None and complexity >= complexity_threshold:
            items.append(dict(rule_id='GIRA_COMPLEX_FUNCTION', severity='warning',
                start_line=fn['start_line'], end_line=fn['end_line'],
                message=f"{fn['qualified_name']}: complexity {complexity} >= {complexity_threshold}. Prioritize review and tests; this does not confirm a defect.",
                source='gira-function-complexity', confirmed_syntax_error=False,
                qualified_name=fn['qualified_name'], complexity=complexity,
                threshold=complexity_threshold))
    return items
