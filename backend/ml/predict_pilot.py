"""Opt-in, unvalidated file score adapter for a trusted local pilot artifact."""

import hashlib
import json
from pathlib import Path

import joblib
import pandas as pd
import sklearn

from backend.sprint2_contracts import FEATURE_NAMES, FEATURE_SCHEMA


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


class PilotScorer:
    """Load one explicitly configured artifact and score Sprint 2 file rows."""

    def __init__(self, path: Path):
        path = Path(path).resolve(strict=True)
        manifest = json.loads(path.with_suffix(".manifest.json").read_text(encoding="utf-8"))
        if manifest.get("artifact_sha256") != _sha256(path):
            raise ValueError("Pilot model hash does not match its manifest")
        if manifest.get("status") != "pilot_not_validated":
            raise ValueError("Unexpected pilot model status")
        if manifest.get("feature_schema_version") != FEATURE_SCHEMA:
            raise ValueError("Pilot model feature schema does not match the Backend")
        if tuple(manifest.get("feature_names", ())) != FEATURE_NAMES:
            raise ValueError("Pilot model feature order does not match the Backend")
        if manifest.get("sklearn_version") != sklearn.__version__:
            raise ValueError("Pilot model scikit-learn version does not match the service")

        # joblib/pickle can execute code while loading; the CLI path must name a
        # trusted local artifact. Verify its manifest hash before loading it.
        bundle = joblib.load(path)
        for key in ("status", "feature_schema_version", "feature_names", "sklearn_version"):
            if bundle.get(key) != manifest[key]:
                raise ValueError(f"Pilot model metadata mismatch: {key}")
        if not hasattr(bundle.get("pipeline"), "predict_proba"):
            raise ValueError("Pilot model does not support predict_proba")
        self.pipeline = bundle["pipeline"]
        self.artifact_sha256 = manifest["artifact_sha256"]

    def score(self, report: dict) -> list[dict]:
        if report.get("feature_schema_version") != FEATURE_SCHEMA:
            raise ValueError("Scan feature schema does not match the pilot model")
        if not report.get("history_complete"):
            raise ValueError("Pilot scoring requires complete Git history")
        files = report["files"]
        if not files:
            return []
        frame = pd.DataFrame(
            [{name: file[name] for name in FEATURE_NAMES} for file in files],
            columns=FEATURE_NAMES,
        ).apply(pd.to_numeric, errors="raise")
        scores = self.pipeline.predict_proba(frame)[:, 1]
        return [
            {"path": file["path"], "pilot_score": float(score)}
            for file, score in zip(files, scores, strict=True)
        ]
