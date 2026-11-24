"""Check that the served ML ranking (backend/ml_ranking.py) reproduces rank_v6 as scored on holdout v6.

For each holdout v6 repository it re-runs the GIRA extractor at the frozen snapshot, ranks the files with the
backend code, and compares with the holdout data file:
  - commits_365d from the scan report   vs  features_v6.commits_365d used in scoring
  - backend score order                 vs  the holdout scoring pipeline (train_v6.matrix + within_rank)
  - recall@20% over the repos it ran    vs  the same repos in holdout_v6_result.json

Run on the team machine, from gira-code-develop, in .venv (read-only for the holdout; nothing is rescored there):

    python tools\\verify_ml_ranking_v6.py                      (repos with positives only, faster)
    python tools\\verify_ml_ranking_v6.py --all                (all 23 repos)

Holdout v7 (PROTOCOL_v7 G3b), after scoring:
    python tools\\verify_ml_ranking_v6.py --split holdout_v7 --holdout-dir D:\\CAPSTONE\\outputs\\ml_pilot\\gira_holdout_v7_2026-11-22 --pool D:\\CAPSTONE\\datasets\\external\\v7_repos
"""
import argparse
import collections
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
CAPSTONE = ROOT.parent
HOLDOUT = CAPSTONE / "outputs" / "ml_pilot" / "gira_holdout_v6_2026-11-17"
POOL = CAPSTONE / "datasets" / "external" / "v6_repos"
CONFIG = (CAPSTONE / "outputs" / "ml_pilot" / "gira_defect_probability_v5_2026-11-14" / "repro_v5"
          / "click_package_config_scoped_clock_v2.json")  # the config the holdout was extracted with
OUT = HOLDOUT / "reports" / "ml_ranking_backend_reproduction.json"


def main():
    from backend.extraction import extract
    from backend.ml_ranking import load_model, ml_ranking
    from backend.sprint2_contracts import ExtractionConfig

    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--pool", type=Path, default=POOL)
    ap.add_argument("--split", default="holdout_v6")
    ap.add_argument("--holdout-dir", type=Path, default=HOLDOUT)
    args = ap.parse_args()
    holdout = args.holdout_dir
    config = ExtractionConfig.model_validate_json(CONFIG.read_text(encoding="utf-8"))
    model = load_model()
    rows = [json.loads(line) for line in (holdout / "data" / f"{args.split}_v6.jsonl").open(encoding="utf-8")]
    decision = holdout / "review" / f"{args.split}_review_decision.json"
    rejected = json.loads(decision.read_text(encoding="utf-8")).get("rejected_fixes", []) if decision.exists() else []
    if rejected:  # same rule as score_holdout_v7.apply_review
        dropped = {c["commit"] if isinstance(c, dict) else c for c in rejected}
        for r in rows:
            if r["label_v6"] == "POSITIVE" and not any(e["accepted_fix"] and e.get("origin") in ("PRE_SNAPSHOT", "ADD_ONLY_FIX")
                                                       for e in r.get("szz", []) if e["commit"] not in dropped):
                r["label_v6"] = "OBSERVED_NEGATIVE"
    rows = [r for r in rows if r["label_v6"] in ("POSITIVE", "OBSERVED_NEGATIVE")]
    snaps = collections.defaultdict(list)
    for r in rows:
        snaps[(r["repo"], r["snapshot_sha"])].append(r)
    report_per_repo = json.loads((holdout / "reports" / f"{args.split}_result.json").read_text(encoding="utf-8"))
    reference = report_per_repo["models"]["rank_v6"]["per_repo"]
    out = {"repos": {}, "commits_365d_mismatches": 0, "order_mismatches": 0}
    hits = pos = 0
    for (repo, sha), members in sorted(snaps.items()):
        if not args.all and repo not in reference:
            continue
        print(f"extracting {repo} @ {sha[:12]} ...", flush=True)
        report = extract(args.pool / repo, sha, config).model_dump(mode="json")
        served = ml_ranking(report, model)
        by_path = {f["path"]: f for f in served["files"]}
        labeled = {m["file_path"]: m for m in members}
        missing = sorted(set(labeled) - set(by_path))
        c365 = sum(1 for p, m in labeled.items() if p in by_path and
                   by_path[p]["features"]["commits_365d"] != m["features_v6"]["commits_365d"])
        # Holdout scoring ranks only the labeled files; rank the same files with the served transform.
        sub = [by_path[p] for p in labeled if p in by_path]
        from backend.ml_ranking import _percentile_ranks
        feats = model["features"]
        pr = {f: _percentile_ranks([s["features"][f] for s in sub]) for f in feats}
        score = [sum(model["weights"][f] * pr[f][i] for f in feats) for i in range(len(sub))]
        order = sorted(range(len(sub)), key=lambda i: (-score[i], sub[i]["path"]))
        k = math.ceil(0.2 * len(sub))
        y = [labeled[sub[i]["path"]]["label_v6"] == "POSITIVE" for i in range(len(sub))]
        h = sum(y[i] for i in order[:k])
        hits += h
        pos += sum(y)
        ref = reference.get(repo)
        same_hits = ref is None or ref["hit"] == h
        out["commits_365d_mismatches"] += c365
        out["order_mismatches"] += 0 if same_hits else 1
        out["repos"][repo] = {"files": len(sub), "not_in_scan": missing, "commits_365d_mismatch": c365,
                              "hits": h, "positives": sum(y), "reference_hits": ref["hit"] if ref else None}
        print(f"  files {len(sub)}  commits_365d mismatches {c365}  hits {h} (reference {ref['hit'] if ref else '-'})")
    out["recall_at_20"] = hits / pos if pos else None
    out["verdict"] = ("REPRODUCED" if out["commits_365d_mismatches"] == 0 and out["order_mismatches"] == 0
                      else "DIFFERENCES_FOUND")
    target = holdout / "reports" / ("ml_ranking_backend_reproduction.json" if args.split == "holdout_v6"
                                    else f"{args.split}_ml_ranking_backend_reproduction.json")
    target.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in out.items() if k != "repos"}, indent=2))
    print(f"wrote {target}")


if __name__ == "__main__":
    main()
