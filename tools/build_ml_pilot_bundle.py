"""Build a local, Git-free bundle for reproducing the GIRA pilot fit."""

import argparse
import hashlib
from pathlib import Path
import shutil
import zipfile


REPO = Path(__file__).resolve().parents[1]
WORKSPACE = REPO.parent
SOURCES = (
    "backend/api_contracts.py",
    "backend/sprint2_contracts.py",
    "backend/ml/__init__.py",
    "backend/ml/train_pilot.py",
)
DATASETS = (
    "click_jun27_label_review.xlsx",
    "underthesea_189_reviewed_v3_2026-11-07.xlsx",
)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build(destination: Path, dataset_dir: Path) -> Path:
    if destination.exists():
        raise FileExistsError(f"Bundle already exists: {destination}")
    inputs = [dataset_dir / name for name in DATASETS]
    missing = [str(path) for path in inputs if not path.is_file()]
    if missing:
        raise FileNotFoundError(f"Missing reviewed workbooks: {missing}")

    destination.mkdir(parents=True)
    for relative in SOURCES:
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(REPO / relative, target)
    for source in inputs:
        target = destination / "datasets" / source.name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)

    (destination / "requirements.txt").write_text(
        "pandas==3.0.6\nscikit-learn==1.9.1\njoblib==1.6.0\n"
        "pydantic==2.14.1\nopenpyxl==3.1.5\n",
        encoding="utf-8",
    )
    (destination / "run_train.ps1").write_text(
        "param([string]$Python = 'python')\n"
        "$ErrorActionPreference = 'Stop'\n"
        "Set-Location -LiteralPath $PSScriptRoot\n"
        "& $Python -m backend.ml.train_pilot "
        "--click (Join-Path $PSScriptRoot 'datasets/click_jun27_label_review.xlsx') "
        "--underthesea (Join-Path $PSScriptRoot 'datasets/underthesea_189_reviewed_v3_2026-11-07.xlsx') "
        "--output (Join-Path $PSScriptRoot 'model/gira_lr_pilot.joblib')\n"
        "if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }\n",
        encoding="utf-8",
    )
    (destination / "README.md").write_text(
        "# GIRA ML pilot — portable bundle\n\n"
        "This folder contains reviewed workbooks and the exact pilot training source. "
        "It does not need Git or the original repository. Keep the workbooks within the team.\n\n"
        "On Windows, install Python 3.15, then in PowerShell from this folder:\n\n"
        "```powershell\n"
        "py -3.15 -m venv .venv\n"
        ".\\.venv\\Scripts\\python.exe -m pip install -r requirements.txt\n"
        ".\\run_train.ps1 -Python .\\.venv\\Scripts\\python.exe\n"
        "```\n\n"
        "If using an activated Conda environment, run "
        "`python -m pip install -r requirements.txt` then `./run_train.ps1`. "
        "The model and manifest appear in `model/`. "
        "Run with Python 3.15 and scikit-learn 1.9.1 when comparing artifacts.\n\n"
        "This is an unvalidated pilot fit. It has no independent temporal test or "
        "calibration and must not be presented as a validated defect probability.\n",
        encoding="utf-8",
    )
    hashes = [f"{sha256(path)}  {path.relative_to(destination).as_posix()}"
              for path in sorted(destination.rglob("*")) if path.is_file()]
    (destination / "SHA256SUMS.txt").write_text("\n".join(hashes) + "\n", encoding="utf-8")

    archive = destination.with_suffix(".zip")
    if archive.exists():
        raise FileExistsError(f"Archive already exists: {archive}")
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for path in sorted(destination.rglob("*")):
            if path.is_file():
                bundle.write(path, path.relative_to(destination))
    return archive


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--datasets", type=Path, default=WORKSPACE / "datasets")
    parser.add_argument("--destination", type=Path,
                        default=WORKSPACE / "outputs" / "gira_ml_pilot_portable")
    args = parser.parse_args()
    print(build(args.destination.resolve(), args.datasets.resolve()))


if __name__ == "__main__":
    main()
