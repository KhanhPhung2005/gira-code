// Copies the backend package into backend-bundle/ so the VSIX can start it (see src/backendLauncher.ts).
const fs = require('node:fs');
const path = require('node:path');
const source = path.join(__dirname, '..', '..', 'backend');
const bundle = path.join(__dirname, '..', 'backend-bundle');
const skip = new Set(['tests', '__pycache__', '.pytest_cache']);
fs.rmSync(bundle, { recursive: true, force: true });
fs.cpSync(source, path.join(bundle, 'backend'), {
  recursive: true,
  filter: from => !skip.has(path.basename(from)) && !/\.(pyc|sqlite3)$/.test(from),
});
fs.copyFileSync(path.join(__dirname, '..', 'backend-requirements.txt'), path.join(bundle, 'requirements.txt'));
