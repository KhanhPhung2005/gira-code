"""Research labeling for the FR-07 pilot amendment A1 (PILOT_AMENDMENT_A1_2026-11-24.md). Stdlib only.

Normal GIRA labeling requires push, maintain or admin permission on the repository (bugfix_labels.py).
Amendment A1 runs the pilot on PUBLIC GitHub repositories that the team does not maintain, so team members
cannot have push permission there. In research mode the backend still verifies WHO labels (the GitHub login
behind the caller's own token) and that the repository is public, but records the permission as "research"
instead of requiring write access.

Research mode is a pilot tool, not a product setting:
  * it is switched on only by the explicit CLI flag --research-labeling;
  * it refuses private repositories;
  * the service refuses to start with both --research-labeling and --risk-score-enablement, so research
    labels can never produce an official risk_score directly.
The GitHub token is used only for these two reads and is never stored or logged.
"""
from __future__ import annotations

import hashlib
import time

from backend.bugfix_labels import GitHubPermissionChecker, LabelError, Permission

RESEARCH_LEVEL = "research"


class ResearchLabelChecker(GitHubPermissionChecker):
    """Identity check without a write-permission requirement, for public repositories only (cached 10 minutes)."""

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
        if repo.get("private") is not False:
            raise LabelError("REPO_NOT_PUBLIC", "Research labeling is limited to public GitHub repositories.", 403)
        login = self._get("/user", token).get("login")
        if not isinstance(login, str) or not login:
            raise LabelError("GITHUB_UNAVAILABLE", "GitHub did not return the account login.", 503)
        result = Permission(login, RESEARCH_LEVEL)
        with self._lock:
            self._cache[key] = (now, result)
        return result
