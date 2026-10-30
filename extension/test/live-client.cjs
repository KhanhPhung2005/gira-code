// Invoked by the Python integration test against a real Uvicorn process.
const { scanService } = require('../out/client');
(async () => {
  const events = [];
  const result = await scanService({ endpoint: process.env.GIRA_TEST_ENDPOINT,
    apiVersion: process.env.GIRA_TEST_API_VERSION || 'v1',
    token: process.env.GIRA_SESSION_TOKEN, requestTimeoutMs: 5000, scanTimeoutMs: 20000, pollIntervalMs: 25,
  }, process.argv[2], process.argv[3] || 'HEAD', event => events.push(event.message), new AbortController().signal);
  process.stdout.write(JSON.stringify({ result, events }));
})().catch(error => { process.stderr.write(error.code || 'UNKNOWN'); process.exitCode = 1; });
