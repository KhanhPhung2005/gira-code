from pathlib import Path
import subprocess
import sys

repo = Path.cwd()
revision = sys.argv[1] if len(sys.argv) > 1 else "HEAD"

pin = subprocess.run(
    ["git", "-C", str(repo), "rev-parse", "--verify",
     "--end-of-options", f"{revision}^{{commit}}"],
    capture_output=True, text=True, check=True,
)
commit_sha = pin.stdout.strip()
print(f"Commit: {commit_sha}")

result = subprocess.run(
    ["git", "-C", str(repo), "show", "--numstat", "--format=", commit_sha],
    capture_output=True, text=True, check=True,
)

for row in result.stdout.splitlines():
    added, deleted, filename = row.split("\t", 2)
    if not (added.isdecimal() and deleted.isdecimal()):
        print(f"{filename}: không tính được dòng")
        continue
    churn = int(added) + int(deleted)
    print(f"{filename}: churn={churn} (+{added}/-{deleted})")