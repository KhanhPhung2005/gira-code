"""Authenticated ranking API, separate from the legacy pilot-scores contract."""
import logging
from uuid import uuid4
from fastapi import Query
from fastapi.responses import JSONResponse
from backend.scoring import RankingService, ScoringError
from backend.review_priority import ReviewPriorityError, review_priority
from backend.ml_ranking import MlRankingError, load_model as load_ml_model, ml_ranking
from backend.sprint2_contracts import EXTRACTOR_VERSION, FEATURE_SCHEMA

logger = logging.getLogger(__name__)


def register_scoring_routes(app, store, repository_id, pilot_scorer, limits=None):
    service = RankingService(pilot_scorer, limits) if pilot_scorer is not None else None

    def error(code, message, status_code):
        busy = code == "SCORING_BUSY"
        return JSONResponse(status_code=status_code,
                            headers={"Retry-After": "2"} if busy else None,
                            content={"error": dict(code=code, message=message,
                                request_id=str(uuid4()), retryable=busy, details={})})

    @app.get("/api/v1/scans/{scan_id}/review-priority")
    def priority(scan_id: str):
        """Within-scan review priority (top 20%, evaluated on holdout v6); never a probability or risk_score."""
        row = store.get(scan_id, repository_id)
        if row is None:
            return error("SCAN_NOT_FOUND", "Scan does not exist.", 404)
        if row["status"]["status"] != "completed":
            return error("RESULT_NOT_READY", "Scan has not completed.", 409)
        report = row["result"]
        if not report or report.get("extractor_version") != EXTRACTOR_VERSION:
            return error("RESCAN_REQUIRED", "Run a new scan with the current extractor.", 409)
        try:
            result = review_priority(report)
        except ReviewPriorityError as exc:
            return error(exc.code, str(exc), exc.status_code)
        return dict(scan_id=scan_id, full_commit_hash=report["full_commit_hash"],
                    feature_schema_version=FEATURE_SCHEMA, **result)

    try:
        ml_model, ml_model_error = load_ml_model(), None
    except MlRankingError as exc:  # a changed model file disables the route instead of serving wrong ranks
        ml_model, ml_model_error = None, exc

    @app.get("/api/v1/scans/{scan_id}/ml-ranking")
    def ml_rank(scan_id: str):
        """Experimental ML ranking (frozen rank_v6). Served next to the official churn ranking, never instead of it."""
        if ml_model is None:
            return error(ml_model_error.code, str(ml_model_error), 500)
        row = store.get(scan_id, repository_id)
        if row is None:
            return error("SCAN_NOT_FOUND", "Scan does not exist.", 404)
        if row["status"]["status"] != "completed":
            return error("RESULT_NOT_READY", "Scan has not completed.", 409)
        report = row["result"]
        if not report or report.get("extractor_version") != EXTRACTOR_VERSION:
            return error("RESCAN_REQUIRED", "Run a new scan with the current extractor.", 409)
        try:
            result = ml_ranking(report, ml_model)
        except MlRankingError as exc:
            return error(exc.code, str(exc), exc.status_code)
        return dict(scan_id=scan_id, full_commit_hash=report["full_commit_hash"],
                    feature_schema_version=FEATURE_SCHEMA, **result)

    @app.get("/api/v1/scans/{scan_id}/ranking")
    def ranking(scan_id: str, limit: int = Query(default=100, ge=1, le=500),
                offset: int = Query(default=0, ge=0)):
        if service is None:
            return error("MODEL_NOT_CONFIGURED", "No trusted pilot model configured.", 503)
        row = store.get(scan_id, repository_id)
        if row is None:
            return error("SCAN_NOT_FOUND", "Scan does not exist.", 404)
        if row["status"]["status"] != "completed":
            return error("RESULT_NOT_READY", "Scan has not completed.", 409)
        report = row["result"]
        if not report or report.get("extractor_version") != EXTRACTOR_VERSION:
            return error("RESCAN_REQUIRED", "Run a new scan with the current extractor.", 409)
        try:
            page = service.rank(report, limit=limit, offset=offset)
        except ScoringError as exc:
            return error(exc.code, str(exc), exc.status_code)
        except Exception:
            logger.exception("Scoring failed for scan %s", scan_id)
            return error("SCORING_FAILED", "Model inference failed.", 500)
        return dict(scan_id=scan_id, full_commit_hash=report["full_commit_hash"],
                    status="pilot_not_validated", feature_schema_version=FEATURE_SCHEMA,
                    model_sha256=pilot_scorer.artifact_sha256,
                    ranking_policy="pilot_score_desc_path_asc_v1", **page)

    return ml_model is not None  # /health reports whether the rank_v6 route can actually serve
