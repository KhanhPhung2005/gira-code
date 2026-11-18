"""User-confirmed bug-fix labels and the v5 defect probability (PROTOCOL v4 §2 model, v5 parameters).

Only a person whose GitHub account has push, maintain or admin permission on the repository's
GitHub remote may write labels. The GitHub token is used for that single check and is never
stored or logged; labels keep the verified login for auditing.
"""
from __future__ import annotations

import hashlib
import json
import math
import random
import re
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

DAY = 86400
PARAMS_PATH = Path(__file__).resolve().parent / "ml" / "v5_params.json"
PARAMS_SHA256 = "934fa39a134b954719b1ca3f09cc8341dd808c89906534211879fbd9bb2d151c"
FIX = re.compile(r"(?i)\b(fix(e[sd]|ing)?|bug(fix)?s?|regression|crash(es|ed)?)\b")
NONB = re.compile(r"(?i)\bfix(e[sd]|ing)?\s+(the\s+)?(typos?|docs?|documentation|lint|ci|tests?|typing|types?|mypy|"
                  r"changelog|readme|links?|spelling|formatting|pre-commit|build)\b")
NON_PRODUCT = {"tests", "test", "testing", "docs", "examples", "bench", "benchmarks", "scripts", "tools", "_vendor",
               "vendor", "_vendored", "_distutils", "changelog", "changelog.d", "newsfragments", "news"}
SHA = re.compile(r"[0-9a-f]{40}")
LABELS = ("bugfix", "not_bugfix")


class LabelError(Exception):
    def __init__(self, code, message, status_code=409, details=None):
        super().__init__(message)
        self.code, self.status_code, self.details = code, status_code, details or {}


def in_scope(path):
    parts = path.split("/")
    return (len(parts) > 1 and not NON_PRODUCT.intersection(parts[:-1])
            and not parts[-1].startswith("test_") and parts[-1] != "conftest.py")


def load_params(path=PARAMS_PATH):
    raw = Path(path).read_bytes().replace(b"\r\n", b"\n")  # tolerate CRLF checkouts
    if hashlib.sha256(raw).hexdigest() != PARAMS_SHA256:
        raise LabelError("MODEL_PARAMS_CHANGED", "Frozen v5 parameters do not match their SHA-256.", 500)
    return json.loads(raw)


# ---------------------------------------------------------------- permission

def github_slug(remote_url):
    """owner/repo for a github.com remote (https or ssh), else None."""
    url = remote_url.strip()
    m = (re.fullmatch(r"https://(?:[^@/]+@)?github\.com/([A-Za-z0-9][A-Za-z0-9-]*)/([A-Za-z0-9_.-]+?)(?:\.git)?/?", url)
         or re.fullmatch(r"(?:ssh://)?git@github\.com[:/]([A-Za-z0-9][A-Za-z0-9-]*)/([A-Za-z0-9_.-]+?)(?:\.git)?/?", url))
    return f"{m[1]}/{m[2]}" if m and m[2] not in (".", "..") else None


@dataclass(frozen=True)
class Permission:
    login: str
    level: str  # admin | maintain | push


class GitHubPermissionChecker:
    """Checks repository write permission with the caller's own GitHub token (cached 10 minutes)."""
    API = "https://api.github.com"
    TTL = 600

    def __init__(self, opener=None):
        self._open = opener or (lambda req: urllib.request.urlopen(req, timeout=10))
        self._cache, self._lock = {}, threading.Lock()

    def _get(self, path, token):
        req = urllib.request.Request(self.API + path, headers={
            "Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "GIRA"})
        try:
            with self._open(req) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code in (401,):
                raise LabelError("GITHUB_TOKEN_INVALID", "The GitHub token was rejected.", 401) from None
            if exc.code in (403, 404):
                raise LabelError("REPO_PERMISSION_DENIED", "This GitHub account cannot access the repository.", 403) from None
            raise LabelError("GITHUB_UNAVAILABLE", "GitHub permission check failed.", 503) from None
        except (urllib.error.URLError, OSError, ValueError):
            raise LabelError("GITHUB_UNAVAILABLE", "GitHub permission check failed.", 503) from None

    def check(self, slug, token):
        if not token or len(token) > 512 or not token.isascii() or any(c.isspace() for c in token):
            raise LabelError("GITHUB_TOKEN_REQUIRED", "Sign in with GitHub to label commits.", 401)
        key = (slug.lower(), hashlib.sha256(token.encode()).hexdigest())
        now = time.monotonic()
        with self._lock:
            hit = self._cache.get(key)
            if hit and now - hit[0] < self.TTL:
                return hit[1]
        repo = self._get(f"/repos/{slug}", token)
        perms = repo.get("permissions") or {}
        level = next((name for name in ("admin", "maintain", "push") if perms.get(name) is True), None)
        if level is None:
            raise LabelError("REPO_PERMISSION_DENIED", "Only people with push permission on this repository can label commits.", 403)
        login = self._get("/user", token).get("login")
        if not isinstance(login, str) or not login:
            raise LabelError("GITHUB_UNAVAILABLE", "GitHub did not return the account login.", 503)
        result = Permission(login, level)
        with self._lock:
            self._cache[key] = (now, result)
        return result


# ---------------------------------------------------------------- history and candidates

def commit_history(reader, sha, since):
    out = reader.run("log", "--first-parent", "-m", "--name-status", "--no-renames", f"--since={since}",
                     "--format=%x1e%H%x1f%ct%x1f%s%x1f%b%x1f", sha, "--").decode("utf-8", "replace")
    commits = []
    for block in out.split("\x1e")[1:]:
        parts = block.split("\x1f")
        if len(parts) < 5:
            continue
        files = set()
        for line in parts[4].splitlines():
            bits = line.split("\t")
            if len(bits) >= 2:
                files.add(bits[-1])
        message = parts[2] + " " + parts[3][:300]
        commits.append({"commit": parts[0], "t": int(parts[1]), "subject": parts[2][:200], "files": files,
                        "keyword": bool(FIX.search(message)) and not NONB.search(message)})
    return commits


def candidates(reader, report, params):
    """Commits the user must label for this scan: every fix-keyword commit plus a deterministic random sample."""
    sha = report["full_commit_hash"]
    t = int(reader.run("show", "-s", "--format=%ct", sha).decode().strip())
    files = {f["path"] for f in report["files"] if in_scope(f["path"])}
    lookback = params["label_lookback_days"] * DAY
    since = datetime.fromtimestamp(t - lookback - DAY, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    year = [c for c in commit_history(reader, sha, since)
            if t - lookback < c["t"] <= t and c["files"] & files]
    keyword = [c for c in year if c["keyword"]]
    others = sorted((c for c in year if not c["keyword"]), key=lambda c: c["commit"])
    rng = random.Random(int(hashlib.sha256(sha.encode()).hexdigest(), 16))
    sample = rng.sample(others, min(params["random_sample"], len(others)))
    for c in keyword:
        c["reason"] = "keyword"
    for c in sample:
        c["reason"] = "random_sample"
    return t, files, year, keyword, sample


def public_candidate(c, files, labels):
    touched = sorted(c["files"] & files)
    row = labels.get(c["commit"])
    return {"commit": c["commit"], "subject": c["subject"], "committed_at": c["t"], "reason": c["reason"],
            "product_files_touched": len(touched), "files_preview": touched[:5],
            "label": row["label"] if row else None, "labeled_by": row["labeler_login"] if row else None}


# ---------------------------------------------------------------- v4 probability

def past_rates(t, files, year, keyword, sample, labels, params):
    labeled = {c["commit"] for c in keyword + sample}
    sampled = [labels[c["commit"]]["label"] == "bugfix" for c in sample]
    p_miss = sum(sampled) / len(sampled) if sampled else 0.0
    rates = []
    w = params["window_days"] * DAY
    for k in range(1, params["past_windows"] + 1):
        start, end = t - w * k, t - w * (k - 1)
        sure, maybe = set(), set()
        for c in year:
            if not start < c["t"] <= end:
                continue
            touched = c["files"] & files
            if c["commit"] in labeled:
                if labels[c["commit"]]["label"] == "bugfix":
                    sure |= touched
            else:
                maybe |= touched
        maybe -= sure
        rates.append((len(sure) + p_miss * len(maybe)) / len(files))
    return rates, p_miss


def file_probabilities(z, beta, mu):
    lo, hi = -20.0, 20.0
    for _ in range(80):
        mid = (lo + hi) / 2
        if sum(1 / (1 + math.exp(-(beta * v + mid))) for v in z) / len(z) < mu:
            lo = mid
        else:
            hi = mid
    c = (lo + hi) / 2
    return [1 / (1 + math.exp(-(beta * v + c))) for v in z]


def predictive_interval(mu, phi, n, draws, seed):
    import numpy as np
    rng = np.random.default_rng(seed)
    p = rng.beta(max(mu * phi, 1e-3), max((1 - mu) * phi, 1e-3), draws)
    obs = rng.binomial(n, p) / n
    return float(np.quantile(obs, 0.05)), float(np.quantile(obs, 0.95))


def defect_probability(reader, report, labels, params):
    if not report.get("history_complete", True):
        raise LabelError("HISTORY_INCOMPLETE", "Full Git history is required.", 409)
    t, files, year, keyword, sample = candidates(reader, report, params)
    if len(files) < 3:
        raise LabelError("TOO_FEW_FILES", "At least 3 product files are required.", 409)
    required = [c["commit"] for c in keyword + sample]
    missing = [c for c in required if c not in labels]
    if missing:
        raise LabelError("LABELS_INSUFFICIENT", "Label every listed commit before probabilities can be computed.", 409,
                         {"required": len(required), "labeled": len(required) - len(missing), "missing": missing[:50]})
    rates, p_miss = past_rates(t, files, year, keyword, sample, labels, params)
    mu = (sum(rates) + params["m"] * params["mu0"]) / (len(rates) + params["m"])
    rows = [f for f in report["files"] if f["path"] in files]
    churn = [f.get("churn") for f in rows]
    logs = [math.log1p(c) for c in churn if c is not None]
    mean = sum(logs) / len(logs) if logs else 0.0
    sd = math.sqrt(sum((x - mean) ** 2 for x in logs) / len(logs)) if logs else 0.0
    z = [0.0 if c is None or sd == 0 else (math.log1p(c) - mean) / sd for c in churn]
    lo, hi = predictive_interval(mu, params["phi"], len(rows), params["interval_draws"], params["interval_seed"])
    p, p_lo, p_hi = (file_probabilities(z, params["beta"], v) for v in (mu, max(lo, 1e-4), min(max(hi, 1e-4), 0.9999)))
    out = [{"path": f["path"], "churn": f.get("churn"), "z_churn": round(zi, 6), "probability": round(a, 6),
            "interval90": [round(b, 6), round(c, 6)]} for f, zi, a, b, c in zip(rows, z, p, p_lo, p_hi)]
    out.sort(key=lambda r: (-r["probability"], r["path"]))
    return {"model": params["model"], "params_sha256": PARAMS_SHA256, "horizon_days": params["window_days"],
            "repository_rate": {"estimate": round(mu, 6), "interval90": [round(lo, 6), round(hi, 6)],
                                "past_quarter_rates": [round(r, 6) for r in rates], "missed_fix_rate": round(p_miss, 6)},
            "labels_used": len(required), "product_files": len(rows),
            "excluded_files": len(report["files"]) - len(rows), "files": out}
