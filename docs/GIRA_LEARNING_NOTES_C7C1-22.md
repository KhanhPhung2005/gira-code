# C7C1-22: scoring and ranking

RankingService receives a completed file report and delegates inference to the existing PilotScorer. It verifies exact file coverage and finite scores in [0, 1], sorts by descending score then path, and returns ranks plus an offset page. It does not change stored reports or function priorities.

A BoundedSemaphore limits concurrent inference for the ranking endpoint. Acquire is non-blocking: saturation returns HTTP 429 with Retry-After. A finally block releases capacity on success or failure; no slot is released while inference is still running. The limit is per process, not distributed. Input limit is 5000 files; page limit is 500. These are implementation defaults, not measured performance guarantees.

GET /api/v1/scans/{scan_id}/ranking?limit=100&offset=0 uses existing authentication. Missing model returns 503; incomplete scan returns 409; missing scan returns 404. Model output remains pilot_not_validated.

Tests: 40 passed across scoring, existing pilot inference and Sprint 2 tests on 2026-11-12. Synthetic model output sample.py=0.5 validates the integration only, not model quality. No UI integration or live HTTP server demonstration was performed. The legacy pilot-scores endpoint is unchanged and outside the new limiter.
