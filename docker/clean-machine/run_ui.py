"""Build and start the clean-machine UI container (code-server + GIRA VSIX), then open http://127.0.0.1:8080.

Usage (from the repository root):
    python docker/clean-machine/run_ui.py [path/to/gira.vsix] [--repo https://github.com/owner/name]
Stop it with:  docker rm -f gira-ui-test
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
IMAGE, NAME = 'gira-clean-ui:test', 'gira-ui-test'


def main():
    version = json.loads((ROOT / 'extension' / 'package.json').read_text(encoding='utf-8'))['version']
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('vsix', nargs='?', type=Path,
                        default=ROOT.parent / 'outputs' / f'gira-{version}-code-warnings.vsix')
    parser.add_argument('--repo', default='https://github.com/pallets/jinja', help='public repository to open')
    args = parser.parse_args()
    if not args.vsix.is_file():
        sys.exit(f'VSIX not found: {args.vsix}. Build it with: python tools/build_connected_vsix.py')
    with tempfile.TemporaryDirectory() as context:
        shutil.copy(args.vsix, Path(context) / 'gira.vsix')
        shutil.copy(HERE / 'Dockerfile.ui', Path(context) / 'Dockerfile')
        subprocess.run(['docker', 'build', '--pull', '--build-arg', f'TEST_REPO={args.repo}', '-t', IMAGE, context],
                       check=True)
    subprocess.run(['docker', 'rm', '-f', NAME], capture_output=True)
    subprocess.run(['docker', 'run', '-d', '--name', NAME, '-p', '127.0.0.1:8080:8080', IMAGE], check=True)
    print('\nOpen http://127.0.0.1:8080 in a browser. Stop with: docker rm -f gira-ui-test')


if __name__ == '__main__':
    main()
