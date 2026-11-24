"""Routes for user-confirmed bug-fix labels and the v5 defect probability (passed holdout v5 H1-H4)."""
import logging
from uuid import uuid4

from fastapi import Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from backend.bugfix_labels import (LABELS, SHA, GitHubPermissionChecker, LabelError, candidates, defect_probability,
                                   github_slug, load_params, public_candidate)
from backend.extraction import ExtractionError, GitReader
from backend.risk_scoring import attach
from backend.sprint2_contracts import EXTRACTOR_VERSION

logger = logging.getLogger(__name__)
PROBABILITY_MODES = ("off", "on")
LABELING_MODES = ("push", "research")  # research: pilot amendment A1 only (backend/research_labeling.py)
VALIDATION = {"holdout": "v5", "gates_passed": ["H1", "H2", "H3", "H4", "H5"], "reproduction_h5": "passed",
              "report": "gira_defect_probability_v5_2026-11-14/reports/holdout_v5_result.md"}


class LabelBody(BaseModel):
    label: str | None


def register_label_routes(app, store, repository, repository_id, config, checker=None, probability_mode="on",
                          risk_enablement=None, labeling_mode="push"):
    if probability_mode not in PROBABILITY_MODES:
        raise ValueError(f"probability_mode must be one of {PROBABILITY_MODES}")
    if labeling_mode not in LABELING_MODES:
        raise ValueError(f"labeling_mode must be one of {LABELING_MODES}")
    if labeling_mode == "research" and risk_enablement is not None:
        raise ValueError("research labeling cannot be combined with an official risk_score")
    checker = checker or GitHubPermissionChecker()
    params = load_params()

    def error(code, message, status_code, details=None):
        return JSONResponse(status_code=status_code, content={"error": dict(
            code=code, message=message, request_id=str(uuid4()), retryable=code == "GITHUB_UNAVAILABLE",
            details=details or {})})

    def reader():
        return GitReader(repository, config)

    def slug():
        try:
            url = reader().run("remote", "get-url", "origin").decode("utf-8", "replace")
        except ExtractionError:
            return None
        return github_slug(url)

    def verified(request):
        name = slug()
        if name is None:
            raise LabelError("REPO_REMOTE_UNSUPPORTED", "Labeling needs a github.com 'origin' remote to verify permission.", 409)
        return name, checker.check(name, request.headers.get("x-github-token", ""))

    def usable_labels():
        # A1 §6: research labels (no push permission) never count outside research mode, so a normally started
        # service, with or without --risk-score-enablement, computes nothing from them.
        labels = store.labels(repository_id)
        if labeling_mode == "research":
            return labels
        return {sha: row for sha, row in labels.items() if row["permission"] != "research"}

    def completed(scan_id):
        row = store.get(scan_id, repository_id)
        if row is None:
            raise LabelError("SCAN_NOT_FOUND", "Scan does not exist.", 404)
        if row["status"]["status"] != "completed":
            raise LabelError("RESULT_NOT_READY", "Scan has not completed.", 409)
        report = row["result"]
        if not report or report.get("extractor_version") != EXTRACTOR_VERSION:
            raise LabelError("RESCAN_REQUIRED", "Run a new scan with the current extractor.", 409)
        return report

    def guarded(fn):
        try:
            return fn()
        except LabelError as exc:
            return error(exc.code, str(exc), exc.status_code, exc.details)
        except ExtractionError as exc:
            return error(exc.code, str(exc), 409)

    @app.get("/api/v1/repository/labeling")
    def labeling_info():
        name = slug()
        return {"github_repository": name, "labeling_supported": name is not None,
                "required_permission": labeling_mode, "labeling_mode": labeling_mode, "probability_mode": probability_mode,
                "official_risk_score_enabled": risk_enablement is not None}

    @app.post("/api/v1/repository/labeling/verify")
    def verify(request: Request):
        def run():
            name, perm = verified(request)
            return {"github_repository": name, "login": perm.login, "permission": perm.level, "can_label": True}
        return guarded(run)

    @app.get("/api/v1/scans/{scan_id}/bugfix-candidates")
    def bugfix_candidates(scan_id: str):
        def run():
            report = completed(scan_id)
            _, files, _, keyword, sample = candidates(reader(), report, params)
            labels = usable_labels()
            rows = [public_candidate(c, files, labels) for c in keyword + sample]
            done = sum(r["label"] is not None for r in rows)
            return {"scan_id": scan_id, "full_commit_hash": report["full_commit_hash"], "github_repository": slug(),
                    "lookback_days": params["label_lookback_days"], "required": len(rows), "labeled": done,
                    "complete": done == len(rows), "commits": rows}
        return guarded(run)

    @app.put("/api/v1/repository/bugfix-labels/{commit}")
    def put_label(commit: str, body: LabelBody, request: Request):
        def run():
            if not SHA.fullmatch(commit):
                raise LabelError("COMMIT_INVALID", "Use a full 40-character lowercase commit SHA.", 422)
            if body.label is not None and body.label not in LABELS:
                raise LabelError("LABEL_INVALID", "label must be 'bugfix', 'not_bugfix' or null.", 422)
            name, perm = verified(request)
            try:
                reader().run("cat-file", "-e", f"{commit}^{{commit}}")
            except ExtractionError:
                raise LabelError("COMMIT_NOT_FOUND", "The commit is not in this repository.", 404) from None
            store.set_label(repository_id, commit, body.label, perm.login, perm.level, name)
            return {"commit": commit, "label": body.label, "labeled_by": perm.login, "permission": perm.level}
        return guarded(run)

    @app.get("/api/v1/scans/{scan_id}/defect-probability")
    def probability(scan_id: str):
        def run():
            report = completed(scan_id)
            labels = usable_labels()
            result = defect_probability(reader(), report, labels, params)  # raises LABELS_INSUFFICIENT first
            if probability_mode != "on":
                raise LabelError("PROBABILITY_DISABLED", "Defect probability is turned off for this service.", 409)
            try:
                result = attach(result, [f["path"] for f in report["files"]], risk_enablement)
            except ValueError:
                raise LabelError("SCORE_INVALID", "The model produced a non-finite or out-of-range score.", 500) from None
            return {"scan_id": scan_id, "full_commit_hash": report["full_commit_hash"],
                    "status": "validated_holdout_v5", "validation": VALIDATION, **result}
        return guarded(run)
