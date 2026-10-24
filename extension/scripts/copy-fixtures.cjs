const fs = require('node:fs');
const path = require('node:path');
const destination = path.join(__dirname, '..', 'fixtures');
fs.mkdirSync(destination, { recursive: true });
for (const name of ['accepted', 'status-running', 'status-completed', 'status-failed', 'result-success', 'result-empty']) {
  fs.copyFileSync(path.join(__dirname, '..', '..', 'backend', 'fixtures', 'api-v1', `${name}.json`),
    path.join(destination, `${name}.json`));
}
