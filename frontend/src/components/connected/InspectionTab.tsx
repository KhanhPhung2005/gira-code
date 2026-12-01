import { useState } from 'react';
import { functionPriorityText, healthFindingText, reasonSummary, warningText } from '../../explain';
import { metric, type FileRow, type FunctionRow, type ScanResult, type SourceFinding } from '../../types/gira';

type Props = {
  result: ScanResult | null;
  rankedFiles: FileRow[];
  selectedPath: string;
  focusLine: number | null;
  source: string;
  sourceFindings: SourceFinding[];
  sourceError: string;
  onInspect: (path: string) => void;
  onOpenFile: (path: string, line?: number) => void;
};

export function InspectionTab({
  result,
  rankedFiles,
  selectedPath,
  focusLine,
  source,
  sourceFindings,
  sourceError,
  onInspect,
  onOpenFile,
}: Props) {
  const [fileFilter, setFileFilter] = useState('');

  if (!result) {
    return (
      <section className="gira-card text-sm text-slate-400">
        Scan a repository before inspecting source.
      </section>
    );
  }

  const files = result.files ?? [];
  const functions: FunctionRow[] = result.functions ?? [];
  const priority = result.review_priority;
  const health = result.code_health;
  const selectedPriority = priority?.[selectedPath];
  const selectedFile = files.find((file) => file.path === selectedPath);
  const selectedFunctions = functions.filter((fn) => fn.file_path === selectedPath);
  const filteredFiles = rankedFiles.filter(
    (f) => !fileFilter.trim() || f.path.toLowerCase().includes(fileFilter.trim().toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <section className="gira-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Code &amp; Inspection · commit {result.full_commit_hash.slice(0, 12)}</h2>
          <input
            value={fileFilter}
            onChange={(e) => setFileFilter(e.target.value)}
            placeholder="Filter files (e.g. api.py)…"
            className="border border-[#343b48] bg-[#0e1013] px-2.5 py-1 font-mono text-xs text-slate-100 outline-none w-64"
          />
        </div>
        <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
          {filteredFiles.map((file) => (
            <button
              key={file.path}
              className={file.path === selectedPath ? 'badge badge-blue' : 'btn-secondary'}
              onClick={() => onInspect(file.path)}
            >
              {file.path}
            </button>
          ))}
        </div>
        {!files.length && <p className="text-sm text-slate-400">No Python files to inspect.</p>}
      </section>

      {selectedFile && (
        <>
          <section className="gira-card space-y-2">
            <h3 className="font-mono text-sky-300 break-all">{selectedFile.path}</h3>
            <p className="text-xs text-slate-400">
              {`LOC ${metric(selectedFile.loc)} · ${metric(selectedFile.function_count)} functions · max complexity ${metric(selectedFile.max_complexity)} · status ${selectedFile.function_analysis_status ?? '—'}`}
            </p>
            <p className="text-xs text-slate-400">
              {`Churn ${metric(selectedFile.churn)} · ${metric(selectedFile.touching_commits)} commits · ${metric(selectedFile.contributor_count)} authors`}
            </p>
            {selectedPriority && (
              <p className="text-xs">
                <span className={selectedPriority.top ? 'badge badge-yellow' : 'badge badge-blue'}>
                  Review priority #{selectedPriority.rank}/{files.length}
                  {selectedPriority.top ? ' · Top 20%' : ''}
                </span>{' '}
                {reasonSummary(selectedPriority).join(' · ')}
              </p>
            )}
            {(selectedPriority?.warnings ?? []).map((w) => (
              <p key={w.code} className="text-xs text-amber-300">
                {warningText(w)}
              </p>
            ))}
            {health?.files[selectedPath] && (
              <div className="text-xs space-y-1">
                <span className="badge badge-blue">
                  {`Code health ${health.files[selectedPath].score.toFixed(1)}/10 · ${health.files[selectedPath].level}${health.files[selectedPath].hotspot ? ' · Hotspot' : ''} (rule-based, not a probability)`}
                </span>
                {health.files[selectedPath].findings.map((f, idx) => (
                  <p key={`${f.rule_id}:${idx}`} className="text-amber-200 flex items-center gap-2">
                    <span>{healthFindingText(f)}</span>
                    {f.line != null && (
                      <button
                        type="button"
                        className="text-sky-300 underline shrink-0"
                        onClick={() => onOpenFile(selectedPath, f.line!)}
                      >
                        Open (L{f.line})
                      </button>
                    )}
                  </p>
                ))}
              </div>
            )}
            {sourceFindings.length > 0 && (
              <div className="space-y-1 pt-1">
                {sourceFindings.map((f, idx) => (
                  <p key={idx} className="text-xs text-amber-300 font-mono flex items-center gap-2">
                    <span>
                      ⚠ [{f.rule_id}] L{f.start_line}–{f.end_line}: {f.message}
                    </span>
                    <button
                      type="button"
                      className="text-sky-300 underline shrink-0 font-sans"
                      onClick={() => onOpenFile(selectedPath, f.start_line)}
                    >
                      Open
                    </button>
                  </p>
                ))}
              </div>
            )}
            {Object.entries(selectedFile.missing_flags ?? {}).map(([name, reason]) => (
              <p key={name} className="text-xs text-amber-300">
                {name}: {reason}
              </p>
            ))}
          </section>

          <section className="gira-card overflow-x-auto">
            <h3 className="font-semibold mb-2">Functions in this file</h3>
            <table className="gira-table">
              <thead>
                <tr>
                  <th>Function</th>
                  <th>Lines</th>
                  <th>Complexity</th>
                  <th>Priority (rule)</th>
                  <th>Editor</th>
                </tr>
              </thead>
              <tbody>
                {selectedFunctions.map((fn, index) => (
                  <tr key={`${fn.qualified_name}:${index}`}>
                    <td>{fn.qualified_name}</td>
                    <td>
                      {fn.start_line}–{fn.end_line}
                    </td>
                    <td>{metric(fn.raw_complexity)}</td>
                    <td>{functionPriorityText(fn.priority_percentile)}</td>
                    <td>
                      <button className="text-sky-300" onClick={() => onOpenFile(fn.file_path, fn.start_line)}>
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!selectedFunctions.length && (
              <p className="text-xs text-slate-400 mt-2">No functions were extracted from this file.</p>
            )}
          </section>

          <section className="gira-card">
            <h3 className="font-semibold mb-1">Source at the scanned commit</h3>
            <p className="text-xs text-slate-400 mb-3">
              Click Open on any function or warning above to jump directly to its line and highlight it below.
            </p>
            {sourceError && <p className="text-xs text-amber-300">{sourceError}</p>}
            {source && (
              <div className="text-xs leading-5 overflow-auto max-h-[560px] bg-slate-950 p-3 rounded font-mono">
                {source.split('\n').map((line, index) => {
                  const lineNum = index + 1;
                  const isFocused = focusLine === lineNum;
                  const hasWarning =
                    sourceFindings.some((f) => lineNum >= f.start_line && lineNum <= f.end_line) ||
                    (health?.files[selectedPath]?.findings ?? []).some((f) => f.line === lineNum);
                  return (
                    <div
                      key={lineNum}
                      id={`code-line-${lineNum}`}
                      className={`flex px-2 ${
                        isFocused
                          ? 'bg-sky-900/60 border-l-2 border-sky-400 text-white'
                          : hasWarning
                          ? 'bg-amber-950/50 border-l-2 border-amber-400 text-amber-100'
                          : ''
                      }`}
                    >
                      <span className="w-12 shrink-0 select-none text-slate-500 text-right pr-3">{lineNum}</span>
                      <span className="whitespace-pre">{line || ' '}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
