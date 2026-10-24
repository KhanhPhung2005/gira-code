# GIRA VS Code extension — Sprint 1

Implements backlog 1.17 (TypeScript extension skeleton) and 1.18 (Scan command connected to a local stub response).

## Run the demo

1. Open the **repository root** (the folder containing `backend`, `extension`, and `.vscode`) in VS Code.
2. In a terminal at the repository root, run `npm --prefix extension ci`.
3. Press F5 and select **Run GIRA Extension (Sprint 1 Stub)**. The pre-launch task compiles the extension and copies the backend fixtures.
4. In the new **Extension Development Host**, open any folder. A Git repository is not required for this stub.
5. Open the Command Palette (Ctrl+Shift+P), run **GIRA: Scan**.
6. Observe the progress notification and the report marked **DEMO / STUB**. Logs are available in Output → GIRA.

For multi-root workspaces, choose a folder when prompted. Repeated Scan commands while a scan is running show an informational message. Closing the report and running Scan opens a new report.

## Demo scenarios

Set `gira.stubScenario` in the Extension Development Host settings:

| Value | Expected behavior |
| --- | --- |
| `success` (default) | Shows `sample.py`, added=2, deleted=0, churn=2; risk score remains unavailable. |
| `empty` | Shows an explicit message that the sample response has no Python files. |
| `failure` | Shows `WORKER_FAILED`; does not replace a previous successful report. |

The selected folder name is only displayed as context. Paths, commit hashes, metrics and scan IDs come from sample JSON, not the selected repository. No Python server, bearer token or network request is needed. The report has scripts disabled. No model inference, AST/function analysis, persistent results or real Git workspace detection is implemented by these two tasks.

## Build and automated checks

```powershell
npm --prefix extension run compile
npm --prefix extension test
```

Build copies the six required fixtures from `backend/fixtures/api-v1` into `extension/fixtures`; this generated directory must stay beside `out` when distributing compiled code. Backend fixtures remain the source of truth. Dependencies are pinned in `package-lock.json`.

Tests cover the stub lifecycle, empty/error responses, safe HTML output, and command wiring through a mocked VS Code API. These are not tests inside a real Extension Development Host. Use the F5 steps above for manual acceptance; also check no-folder warning, multi-root selection/cancellation, repeat Scan, closing/reopening the report, and recovery after a simulated failure.

Review/acceptance by the team remains separate from implementation and automated checks.

Reference: [VS Code Extension Anatomy](https://code.visualstudio.com/api/get-started/extension-anatomy).
