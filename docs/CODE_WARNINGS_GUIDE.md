# Code warnings and snapshot annotations

Implemented in the VS Code project on 2026-11-17. This feature does not localize defects from the pilot ML file score.

## Use

1. Restart the updated `backend.sprint2_api` service. Keep the same session token in the service and extension.
2. Build the dashboard with `npm --prefix frontend run build:extension` and the extension with `npm --prefix extension run compile` (already built during implementation).
3. Launch the development extension from the repository root:
   `code --new-window --extensionDevelopmentPath="$PWD\extension" .`
4. Run **GIRA: Scan** for a local repository or public GitHub URL.
5. Select **Code warnings (VS Code)** in the report, or run **GIRA: Show Code Warnings** from the Command Palette, then choose a file.
6. The extension opens `gira-snapshot:` source at the scanned SHA, read-only. Hover highlighted ranges for the rule and reason; inspect **View > Problems** for the same findings.
7. The existing file/function navigation buttons also open the pinned snapshot, including GitHub repositories without a corresponding local workspace folder.

## Rules and colors

- Yellow: `GIRA_COMPLEX_FUNCTION` for functions with raw complexity >= `gira.complexityWarningThreshold` (default 15, allowed 1..1000). This is a configurable review heuristic, not a validated model threshold or a confirmed bug.
- Red: `GIRA_SYNTAX_ERROR`, syntax rejected by the backend's current Python compiler/parser. The message records the Python runtime. This is not a claim that every Python version rejects the same source.
- No marker: does not mean defect-free. This implementation does not detect every runtime, logic, dependency or security issue.

File ML scores are not used to choose individual lines. Source is compiled only for syntax validation, never executed. The current rules do not execute imports, target tests, hooks or builds.

## Local editor safety

Visible local Python files are annotated only when they belong to the scanned root and their text matches the pinned blob after CRLF/CR normalization to LF. Real content edits immediately remove diagnostics and highlights; the status bar explains that results are stale. Undoing edits or restoring matching content permits annotations again. Changing the threshold reloads the findings. Late responses from older scans are ignored. Switching scans clears old annotations. Closing a document removes its Problems entries and highlights; late responses cannot restore them. Reopening validates the current text against the pinned snapshot again, so edits made on disk while closed cannot leave old line markers visible.

Tokens remain in the extension host. The webview only sends intent; it never receives the token. GitHub source/findings requests use the same validated `/github/{session_id}` prefix as the scan. The backend allows only files recorded in the completed report and reuses the source-preview size limit of 256 KiB. The extension rejects mismatched SHA, scan, path, rule severity and invalid line ranges.

## API

`GET /api/v1/scans/{scan_id}/findings?path=src/example.py&complexity_threshold=15`

Requires Bearer authentication. Returns:

```json
{
  "findings_schema_version": "code-findings-v1",
  "scan_id": "...",
  "full_commit_hash": "...",
  "path": "src/example.py",
  "complexity_threshold": 15,
  "items": [
    {
      "rule_id": "GIRA_COMPLEX_FUNCTION",
      "severity": "warning",
      "start_line": 10,
      "end_line": 30,
      "message": "...",
      "source": "gira-function-complexity",
      "confirmed_syntax_error": false,
      "qualified_name": "example",
      "complexity": 18,
      "threshold": 15
    }
  ]
}
```

Positions are 1-based, inclusive lines, displayed as whole-line backgrounds and Problems diagnostics. Existing scan/result/feature schemas and the database are unchanged. Findings are computed on demand for the chosen file.

## Acceptance to run in VS Code

- Local scan: set threshold 2 for a fixture containing a function with one `if`; verify yellow and identical Problems/hover values.
- Open a Python file containing invalid syntax at the scanned commit; verify red on the actual syntax-error line.
- Insert a line in the local workspace file; verify old markers vanish and the stale status appears. Undo the insertion; verify markers return.
- Close an annotated local document: its Problems entries should disappear. Edit it externally, reopen it, and verify stale markers remain hidden; restoring snapshot content permits annotations again.
- Scan a GitHub URL, then use a function navigation button; verify the read-only source matches the displayed SHA and cannot overwrite a workspace file.
- Repeat with a new scan and change the threshold; verify old decorations are cleared.

Automated tests cover the rule API, no target-code execution, pinned source despite workspace edits, mounted GitHub endpoints, authentication/path bounds, source identity, stale edits/undo, Windows newlines, thresholds and late responses. Actual VS Code visual acceptance remains pending.

Validation on 2026-11-17: 52 extension tests passed; full backend suite 139 passed / 1 skipped in an isolated test environment; frontend production extension bundle built successfully. One existing httpx deprecation warning. The project's .venv is missing pandas for the existing optional pilot tests; runtime without --pilot-model is unaffected by that test dependency. Team visual acceptance is still pending.

## Logic and test-structure hints (2026-11-17)
GIRA_UNREACHABLE_CODE highlights statements after an unconditional return/raise in the same statement block. It does not infer general reachability across if/try/loops. GIRA_NESTED_TEST warns about test_* functions directly nested inside another test_* function, which pytest does not collect as independent tests. Both are yellow review warnings independent of the complexity threshold, not model predictions or proof of a business-rule defect. The legacy HTML report now includes a code-warnings link and clickable function names. Only the two internal snapshot navigation commands are enabled; scripts remain disabled. Regression fixture matching customer-discount-system: return at line 4 makes lines 5-7 unreachable; nested tests are independently flagged. Restart backend and reload the development extension before rescanning.

## VSIX 0.2.5
Install the newly generated 0.2.5 VSIX with Extensions > ... > Install from VSIX, then reload VS Code. Keep backend running (restart it from the same terminal if Python source changed, preserving the session token). The dirty-working-tree warning is informational: analysis uses the selected Git commit. Open a folder for local scan; the source picker also permits GitHub URL without a local workspace. CSS reset now stays in the base layer so Tailwind padding utilities apply. Rebuild with python tools/build_connected_vsix.py --out <destination.vsix>; this uses vsce 4.1.1 and no longer requires gira-0.2.0.vsix.
