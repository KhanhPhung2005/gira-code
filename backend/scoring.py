"""Bounded pilot inference and deterministic file ranking (C7C1-22)."""
from dataclasses import dataclass
import math
from threading import BoundedSemaphore


class ScoringError(Exception):
    def __init__(self, code, message, status_code):
        super().__init__(message)
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class ScoringLimits:
    max_concurrent_jobs: int = 1
    max_files_per_job: int = 5000
    max_results: int = 500

    def __post_init__(self):
        for value in (self.max_concurrent_jobs, self.max_files_per_job, self.max_results):
            if type(value) is not int or value < 1:
                raise ValueError("Limits must be positive integers")


class RankingService:
    """One process owns the service; reject excess work instead of queuing."""
    def __init__(self, scorer, limits=None):
        self.scorer = scorer
        self.limits = limits or ScoringLimits()
        self._slots = BoundedSemaphore(self.limits.max_concurrent_jobs)

    def rank(self, report, *, limit=100, offset=0):
        if type(limit) is not int or not 1 <= limit <= self.limits.max_results:
            raise ScoringError("INVALID_LIMIT", "Invalid result limit.", 422)
        if type(offset) is not int or offset < 0:
            raise ScoringError("INVALID_OFFSET", "Invalid result offset.", 422)
        files = report.get("files")
        if not isinstance(files, list):
            raise ScoringError("INVALID_REPORT", "Report files are missing.", 409)
        if len(files) > self.limits.max_files_per_job:
            raise ScoringError("SCORING_LIMIT_EXCEEDED", "Too many files to score.", 413)
        paths = [item.get("path") for item in files if isinstance(item, dict)]
        if (len(paths) != len(files)
                or any(not isinstance(p, str) or not p for p in paths)
                or len(set(paths)) != len(paths)):
            raise ScoringError("INVALID_REPORT", "Invalid or duplicate file paths.", 409)
        if not self._slots.acquire(blocking=False):
            raise ScoringError("SCORING_BUSY", "Another scoring job is running.", 429)
        try:
            try:
                predictions = self.scorer.score(report)
            except (ValueError, KeyError, TypeError) as exc:
                raise ScoringError("PILOT_FEATURES_UNAVAILABLE",
                                   "Report is incompatible with the pilot model.", 409) from exc
            expected, seen, ranked = set(paths), set(), []
            def invalid():
                return ScoringError("INVALID_MODEL_OUTPUT", "Invalid model predictions.", 500)
            if not isinstance(predictions, list):
                raise invalid()
            for item in predictions:
                if not isinstance(item, dict):
                    raise invalid()
                path, value = item.get("path"), item.get("pilot_score")
                if (not isinstance(path, str) or path not in expected or path in seen
                        or isinstance(value, (bool, str))):
                    raise invalid()
                try:
                    score = float(value)
                except (TypeError, ValueError, OverflowError) as exc:
                    raise invalid() from exc
                if not math.isfinite(score) or not 0 <= score <= 1:
                    raise invalid()
                seen.add(path)
                ranked.append(dict(path=path, pilot_score=score))
            if seen != expected:
                raise invalid()
            ranked.sort(key=lambda item: (-item["pilot_score"], item["path"]))
            for position, item in enumerate(ranked, 1):
                item["rank"] = position
            page = ranked[offset:offset + limit]
            next_offset = offset + len(page)
            return dict(total=len(ranked), limit=limit, offset=offset,
                        next_offset=next_offset if next_offset < len(ranked) else None,
                        scores=page)
        finally:
            # Never release a slot while inference is still executing.
            self._slots.release()
