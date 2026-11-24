"""FR-07: official risk_score, gated by the real-user pilot (PILOT_PROTOCOL_risk_score_2026-11-19.md, amendment A1).

risk_score is the v5 defect probability of a product file (probability of a confirmed bug-fix change within
90 days). It is filled ONLY when the service is started with --risk-score-enablement pointing to the PASS manifest
written by pilot_tools.py evaluate. The manifest, the pilot result next to it, the pilot protocol and the frozen v5
parameters are all checked by SHA-256 at startup; anything else keeps risk_score null with a reason.

Amendment A1 (PILOT_AMENDMENT_A1_2026-11-24.md) runs the same pilot on public repositories with research labels.
Its manifest additionally carries amendment "A1", the amendment's SHA-256 and label_mode "research"; a manifest
that names any other or a modified amendment is rejected.

Stdlib only, so it can be unit tested without the web stack.
"""
import hashlib
import json
import math
from dataclasses import dataclass
from pathlib import Path

from backend.bugfix_labels import PARAMS_SHA256

KIND = "gira-risk-score-enablement-v1"
PILOT_PROTOCOL_SHA256 = "6e92da15cc3bbccaf02d47ed7c865735c33e4db855ae1f5c0bd91bfb08fda96d"
MODEL = "gira-defect-probability-v5"
POLICY = "risk-score-v5-pilot-2026-11-19"
A1_AMENDMENT_SHA256 = "9e1c08a19a8e6ee24e88afe40a5f79df7c8073a7a17500dd42dd0e68662422be"
POLICY_A1 = "risk-score-v5-pilot-2026-11-19+A1"
REASON_DISABLED = "PILOT_NOT_PASSED"      # service runs without a valid enablement manifest
REASON_OUT_OF_SCOPE = "OUT_OF_SCOPE"      # tests, docs, scripts, top-level files: not scored by v5


class EnablementError(ValueError):
    """Raised at startup; the service refuses to start with an invalid manifest instead of silently scoring."""


def _sha(path):
    return hashlib.sha256(Path(path).read_bytes().replace(b"\r\n", b"\n")).hexdigest()


@dataclass(frozen=True)
class Enablement:
    manifest_sha256: str
    result_sha256: str
    repos: int
    created_at: str
    amendment: str | None = None

    def metadata(self):
        return {"policy": POLICY_A1 if self.amendment == "A1" else POLICY, "enabled": True, "model": MODEL,
                "params_sha256": PARAMS_SHA256, "pilot_protocol_sha256": PILOT_PROTOCOL_SHA256,
                "pilot_amendment": self.amendment,
                "pilot_amendment_sha256": A1_AMENDMENT_SHA256 if self.amendment == "A1" else None,
                "label_mode": "research" if self.amendment == "A1" else "push",
                "enablement_sha256": self.manifest_sha256,
                "pilot_result_sha256": self.result_sha256, "pilot_repos": self.repos, "enabled_at": self.created_at}


def load_enablement(path):
    """Validate a PASS manifest from pilot_tools.py evaluate. Returns Enablement or raises EnablementError."""
    path = Path(path)
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise EnablementError(f"Cannot read risk_score enablement manifest: {exc}") from None
    if not isinstance(manifest, dict) or manifest.get("kind") != KIND or manifest.get("verdict") != "PASS":
        raise EnablementError("The manifest is not a PASS risk_score enablement.")
    if manifest.get("model") != MODEL or manifest.get("params_sha256") != PARAMS_SHA256:
        raise EnablementError("The manifest was made for other model parameters.")
    if manifest.get("protocol_sha256") != PILOT_PROTOCOL_SHA256:
        raise EnablementError("The manifest was made under another pilot protocol.")
    amendment = manifest.get("amendment")
    if amendment is None:
        if "amendment_sha256" in manifest or "label_mode" in manifest:
            raise EnablementError("The manifest carries amendment fields without naming an amendment.")
    elif not (amendment == "A1" and manifest.get("amendment_sha256") == A1_AMENDMENT_SHA256
              and manifest.get("label_mode") == "research"):
        raise EnablementError("The manifest names an unknown or modified pilot amendment.")
    result_path = path.parent / "pilot_result.json"
    if not result_path.is_file() or _sha(result_path) != manifest.get("result_sha256"):
        raise EnablementError("pilot_result.json is missing or does not match the manifest.")
    result = json.loads(result_path.read_text(encoding="utf-8"))
    gates = result.get("gates") or {}
    if result.get("verdict") != "PASS" or gates.get("A_agreement") is not True or gates.get("B_retro_H1_H3") is not True:
        raise EnablementError("The pilot result does not record a PASS.")
    if result.get("amendment") != amendment:
        raise EnablementError("The pilot result and the manifest disagree about the amendment.")
    repos = manifest.get("repos")
    if not isinstance(repos, int) or repos < 3:
        raise EnablementError("The pilot needs at least 3 repositories.")
    return Enablement(_sha(path), manifest["result_sha256"], repos, str(manifest.get("created_at", "")), amendment)


def _score(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 0 <= value <= 1:
        raise ValueError("risk_score must be a finite probability in [0, 1]")
    return float(value)


def attach(probability, report_paths, enablement):
    """Add risk_score fields to a defect-probability payload. Pure; returns a new dict.

    Scored files get risk_score = probability (enabled) or null + PILOT_NOT_PASSED (disabled).
    Files of the scan that v5 does not score are listed in unscored_files with OUT_OF_SCOPE.
    """
    enabled = enablement is not None
    files = []
    for item in probability["files"]:
        p = _score(item["probability"])
        files.append({**item, "risk_score": p if enabled else None, "risk_score_reason": None if enabled else REASON_DISABLED})
    scored = {f["path"] for f in files}
    unscored = [{"path": path, "risk_score": None, "risk_score_reason": REASON_OUT_OF_SCOPE}
                for path in sorted(report_paths) if path not in scored]
    return {**probability, "official_risk_score_enabled": enabled,
            "risk_score": enablement.metadata() if enabled else {"policy": POLICY, "enabled": False, "reason": REASON_DISABLED},
            "files": files, "unscored_files": unscored}
