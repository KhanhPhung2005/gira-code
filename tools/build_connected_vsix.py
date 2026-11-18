"""Build a complete local VSIX from current sources (no legacy base VSIX needed)."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / 'extension'
VSCE = '@vscode/vsce@4.1.1'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path)
    parser.add_argument('--skip-build', action='store_true', help='Use already built frontend and extension output')
    args = parser.parse_args()
    package = json.loads((EXTENSION/'package.json').read_text(encoding='utf-8'))
    output = (args.out or ROOT.parent/'outputs'/f"gira-{package['version']}-code-warnings.vsix").resolve()
    if not args.skip_build:
        npm = shutil.which('npm.cmd') or shutil.which('npm')
        if not npm:
            raise RuntimeError('Install Node.js/npm and run npm ci for frontend and extension first.')
        subprocess.run([npm, '--prefix', 'frontend', 'run', 'build:extension'], cwd=ROOT, check=True)
        subprocess.run([npm, '--prefix', 'extension', 'run', 'compile'], cwd=ROOT, check=True)
    for name in ('out/extension.js', 'out/codeWarnings.js', 'dist/extension.html'):
        if not (EXTENSION/name).is_file():
            raise FileNotFoundError(f'Missing {name}; build current sources before packaging.')
    output.parent.mkdir(parents=True, exist_ok=True)
    npx = shutil.which('npx.cmd') or shutil.which('npx')
    if not npx:
        raise RuntimeError('Node.js/npx is required to package the extension.')
    subprocess.run([npx, '--yes', VSCE, 'package', '--no-dependencies',
        '--allow-missing-repository', '--skip-license',
        '--baseContentUrl', 'https://github.com/KhanhPhung2005/gira-code/blob/develop/extension',
        '--baseImagesUrl', 'https://raw.githubusercontent.com/KhanhPhung2005/gira-code/develop/extension',
        '--out', str(output)], cwd=EXTENSION, check=True)
    with zipfile.ZipFile(output) as bundle:
        if bundle.testzip() is not None:
            raise ValueError('VSIX archive failed integrity check.')
        packed = json.loads(bundle.read('extension/package.json'))
        assert packed['version'] == package['version']
        assert 'extension/out/codeWarnings.js' in bundle.namelist()
        html = bundle.read('extension/dist/extension.html').decode('utf-8')
        import re
        for asset in re.findall(r'(?:src|href)="\./(assets/[^\"]+)"', html):
            assert 'extension/dist/'+asset in bundle.namelist(), f'Missing asset: {asset}'
    print(output)


if __name__ == '__main__':
    main()
