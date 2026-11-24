"""Code Health (code-health-rules-v1): a rule-based 1-10 maintainability score per Python file, plus hotspots.

This replaces the role risk_score was meant to play in the dashboard ("how worried should I be about this file?")
with something GIRA can state honestly: a documented rule over measurable code facts, in the style of commercial
code-health tools. It is NOT a defect probability, it is not validated against bug-fix outcomes, and it never sets
risk_score. The FR-07 pilot (amendment A1) failed, so no calibrated per-file probability is official.

Score: start at 10 and subtract the penalties of the rules below; the result is clamped to [1, 10] and rounded to
one decimal. Each rule looks at the worst function (or the file) and has fixed, versioned thresholds that follow
common maintainability conventions (function length, cyclomatic complexity, nesting, parameter count, file size).
Levels: healthy >= 8, warning >= 4, alert < 4.

Hotspot (churn-top20-x-health-below-8-v1): a file in the official churn top 20% (within_repo_top20_log_churn_v3)
whose health is below 8. It marks code that changes often AND is hard to maintain: refactor or review it first.

Stdlib only; the analysed source is parsed with ast and never executed.
"""
import ast

POLICY = "code-health-rules-v1"
HOTSPOT_POLICY = "churn-top20-x-health-below-8-v1"
STATUS = "rule_based_not_validated"
HEALTHY, WARNING = 8.0, 4.0
CONTROL = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.Try, ast.With, ast.AsyncWith, ast.Match)
if hasattr(ast, "TryStar"):
    CONTROL = CONTROL + (ast.TryStar,)

# rule_id: (what is measured, [(minimum value, penalty), ...] from the mildest step to the worst)
RULES = {
    "COMPLEX_FUNCTION": ("highest cyclomatic complexity of a function", [(10, 1.0), (15, 2.0), (25, 3.0)]),
    "LONG_FUNCTION": ("longest function in lines", [(51, 1.0), (101, 2.0), (201, 3.0)]),
    "DEEP_NESTING": ("deepest nesting of if/for/while/try/with/match inside a function", [(4, 1.0), (6, 2.0)]),
    "MANY_PARAMETERS": ("most parameters of a function (self/cls excluded)", [(6, 0.5), (9, 1.0)]),
    "LARGE_FILE": ("executable lines of code in the file", [(500, 1.0), (1000, 2.0)]),
    "MANY_COMPLEX_FUNCTIONS": ("functions with complexity >= 10", [(3, 1.0), (6, 2.0)]),
}
THRESHOLDS = {rule: [{"min": low, "penalty": penalty} for low, penalty in steps] for rule, (_, steps) in RULES.items()}


class CodeHealthError(ValueError):
    def __init__(self, code, message, status_code=409):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def _nesting(statements, depth=0):
    """Deepest control-flow nesting below a function body; nested functions/classes are measured on their own."""
    deepest = depth
    for node in statements:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            continue
        if isinstance(node, CONTROL):
            inner = depth + 1
            blocks = [getattr(node, "body", [])]
            if isinstance(node, ast.If) and len(node.orelse) == 1 and isinstance(node.orelse[0], ast.If):
                deepest = max(deepest, _nesting(node.orelse, depth))  # elif stays at the same level
            else:
                blocks.append(getattr(node, "orelse", []))
            blocks.append(getattr(node, "finalbody", []))
            blocks += [handler.body for handler in getattr(node, "handlers", [])]
            blocks += [case.body for case in getattr(node, "cases", [])]
            deepest = max([deepest, inner] + [_nesting(block, inner) for block in blocks if block])
        else:
            for field in ("body", "orelse", "finalbody"):
                block = getattr(node, field, None)
                if isinstance(block, list) and block and isinstance(block[0], ast.stmt):
                    deepest = max(deepest, _nesting(block, depth))
    return deepest


def _parameters(node):
    args = node.args
    names = [a.arg for a in args.posonlyargs + args.args]
    if names and names[0] in ("self", "cls"):
        names = names[1:]
    count = len(names) + len(args.kwonlyargs)
    return count + (1 if args.vararg else 0) + (1 if args.kwarg else 0)


def _ast_functions(tree):
    """(first line incl. decorators, def line, name, nesting, parameters, length) of every function."""
    found = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            first = min([node.lineno] + [d.lineno for d in node.decorator_list])
            found.append(dict(first=first, line=node.lineno, name=node.name, nesting=_nesting(node.body),
                              parameters=_parameters(node), length=(node.end_lineno or node.lineno) - first + 1))
    return found


def _penalty(rule, value):
    applied = None
    for low, penalty in RULES[rule][1]:
        if value is not None and value >= low:
            applied = (low, penalty)
    return applied


def file_health(content, functions, executable_loc=None, filename="<snapshot>"):
    """Score one file. `functions` are the scan's function records (qualified_name, start/end line, raw_complexity)."""
    try:
        tree = ast.parse(content, filename=filename)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return {"score": None, "level": None, "reason": "SOURCE_NOT_PARSEABLE", "findings": []}
    parsed = _ast_functions(tree)
    by_line = {}
    for item in parsed:
        by_line.setdefault(item["first"], item)
        by_line.setdefault(item["line"], item)
    measured = []  # one entry per function: name, line, complexity, length, nesting, parameters
    for fn in functions or []:
        node = by_line.get(fn.get("start_line"))
        measured.append(dict(name=fn.get("qualified_name") or (node or {}).get("name") or "?",
                             line=fn.get("start_line"), complexity=fn.get("raw_complexity"),
                             length=(fn["end_line"] - fn["start_line"] + 1) if fn.get("end_line") and fn.get("start_line") else None,
                             nesting=node["nesting"] if node else None, parameters=node["parameters"] if node else None))
    if not functions:  # no scan function records (for example analysis skipped): fall back to the AST alone
        measured = [dict(name=item["name"], line=item["first"], complexity=None, length=item["length"],
                         nesting=item["nesting"], parameters=item["parameters"]) for item in parsed]

    def worst(key):
        values = [m for m in measured if isinstance(m.get(key), int)]
        return max(values, key=lambda m: (m[key], -(m["line"] or 0))) if values else None

    findings = []
    for rule, key in (("COMPLEX_FUNCTION", "complexity"), ("LONG_FUNCTION", "length"),
                      ("DEEP_NESTING", "nesting"), ("MANY_PARAMETERS", "parameters")):
        top = worst(key)
        hit = _penalty(rule, top[key]) if top else None
        if hit:
            findings.append(dict(rule_id=rule, penalty=hit[1], value=top[key], threshold=hit[0],
                                 function=top["name"], line=top["line"]))
    hit = _penalty("LARGE_FILE", executable_loc if isinstance(executable_loc, int) else None)
    if hit:
        findings.append(dict(rule_id="LARGE_FILE", penalty=hit[1], value=executable_loc, threshold=hit[0],
                             function=None, line=None))
    complex_count = sum(1 for m in measured if isinstance(m.get("complexity"), int) and m["complexity"] >= 10)
    hit = _penalty("MANY_COMPLEX_FUNCTIONS", complex_count)
    if hit:
        findings.append(dict(rule_id="MANY_COMPLEX_FUNCTIONS", penalty=hit[1], value=complex_count, threshold=hit[0],
                             function=None, line=None))
    score = round(max(1.0, min(10.0, 10.0 - sum(f["penalty"] for f in findings))), 1)
    level = "healthy" if score >= HEALTHY else "warning" if score >= WARNING else "alert"
    findings.sort(key=lambda f: (-f["penalty"], f["rule_id"]))
    return {"score": score, "level": level, "reason": None, "findings": findings}


def code_health(report, sources, churn_top=None):
    """Score every file of a completed scan.

    sources: {path: str | None} pinned source text (None = unreadable, reported as unavailable).
    churn_top: {path: bool} official churn top-20% flags, or None when the ranking is unavailable (no hotspots).
    """
    files, unavailable = [], []
    for item in report.get("files", []):
        path = item["path"]
        content = sources.get(path)
        if content is None:
            unavailable.append({"path": path, "reason": "SOURCE_UNAVAILABLE"})
            continue
        result = file_health(content, item.get("functions") or [], item.get("executable_loc"), path)
        if result["score"] is None:
            unavailable.append({"path": path, "reason": result["reason"]})
            continue
        top = churn_top.get(path) if churn_top is not None else None
        files.append({"path": path, "score": result["score"], "level": result["level"], "findings": result["findings"],
                      "churn_top": top, "hotspot": None if top is None else bool(top and result["score"] < HEALTHY)})
    files.sort(key=lambda f: (f["score"], f["path"]))
    return {"status": STATUS, "policy": POLICY, "hotspot_policy": HOTSPOT_POLICY if churn_top is not None else None,
            "official_risk_score_enabled": False, "levels": {"healthy": HEALTHY, "warning": WARNING},
            "thresholds": THRESHOLDS, "hotspots": sum(1 for f in files if f["hotspot"]),
            "files": files, "unavailable_files": unavailable}
