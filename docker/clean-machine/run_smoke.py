"""Build the clean-machine image from a VSIX and run the backend smoke test.

Usage (from the repository root):
    python docker/clean-machine/run_smoke.py [path/to/gira.vsix] [--repo https://github.com/owner/name]
Default VSIX: ../outputs/gira-<version>-code-warnings.vsix for the version in extension/package.json.
"""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
IMAGE = 'gira-clean-machine:test'


def main():
    version = json.loads((ROOT / 'extension' / 'package.json').read_text(encoding='utf-8'))['version']
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('vsix', nargs='?', type=Path,
                        default=ROOT.parent / 'outputs' / f'gira-{version}-code-warnings.vsix')
    parser.add_argument('--repo', default='https://github.com/pallets/jinja', help='public repository to scan')
    args = parser.parse_args()
    if not args.vsix.is_file():
        sys.exit(f'VSIX not found: {args.vsix}. Build it with: python tools/build_connected_vsix.py')
    with tempfile.TemporaryDirectory() as context:
        shutil.copy(args.vsix, Path(context) / 'gira.vsix')
        for name in ('Dockerfile', 'smoke_backend.py'):
            shutil.copy(HERE / name, Path(context) / name)
        subprocess.run(['docker', 'build', '--pull', '-t', IMAGE, context], check=True)
    print(f'\nRunning the smoke test with {args.vsix.name} on {args.repo}\n', flush=True)
    done = subprocess.run(['docker', 'run', '--rm', '-e', f'GIRA_TEST_REPO={args.repo}', IMAGE])
    sys.exit(done.returncode)


if __name__ == '__main__':
    main()
