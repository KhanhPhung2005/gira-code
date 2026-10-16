from pathlib import Path
import subprocess

repo = Path.cwd()
result = subprocess.run(
    ["git", "-C", str(repo), "show", "--numstat", "--format=", "HEAD"],
    capture_output=True,
    text=True,
    check=True,
)

for row in result.stdout.splitlines():
    added, deleted, filename = row.split("\t", 2)
    if not (added.isdecimal() and deleted.isdecimal()):
        print(f"{filename}: không tính được dòng (ví dụ file nhị phân)")
        continue

    churn = int(added) + int(deleted)
    print(f"{filename}: churn={churn} (+{added}/-{deleted})")