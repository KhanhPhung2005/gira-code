import { healthFindingText, type CodeHealth } from '../../explain';
import type { ScanResult } from '../../types/gira';

type Props = {
  workspace: string;
  error: string;
  result: ScanResult | null;
  health?: CodeHealth;
  onUpdateToken: () => void;
  onInspect: (path: string) => void;
  onOpenLine: (path: string, line: number) => void;
};

export function DiagnosticsTab({
  workspace,
  error,
  result,
  health,
  onUpdateToken,
  onInspect,
  onOpenLine,
}: Props) {
  const filesWithFindings = health
    ? Object.entries(health.files).filter(([, info]) => info.findings.length > 0)
    : [];

  return (
    <div className="space-y-4">
      <section className="gira-card space-y-2">
        <h2 className="font-semibold">Diagnostics</h2>
        <p className="text-sm">
          Workspace: <span className="font-mono break-all">{workspace || 'Not open'}</span>
        </p>
        <p className="text-sm">
          Backend: {error ? 'Connection/scan error' : result ? 'Scan result received' : 'Not checked'}
        </p>
        <p className="text-sm">
          Report schema: {result?.result_schema_version ?? '—'} · Feature schema: {result?.feature_schema_version ?? '—'}
        </p>
        <p className="text-sm">
          History: {result ? (result.history_complete === false ? 'Incomplete' : 'Complete per report') : '—'}
        </p>
        {error && <p className="text-sm text-rose-300">{error}</p>}
        <button className="btn-secondary" onClick={onUpdateToken}>
          Update session token
        </button>
      </section>

      {result?.warnings.map((warning, index) => (
        <section key={index} className="gira-card text-sm">
          <p className="text-amber-300">
            {warning.code ?? 'WARNING'} {warning.file_path ? `· ${warning.file_path}` : ''}
          </p>
          <p>{warning.message}</p>
          {warning.next_action && <p className="text-slate-400">{warning.next_action}</p>}
        </section>
      ))}

      {health && (
        <section className="gira-card space-y-2">
          <h3 className="font-semibold text-sm">Code Health &amp; Complexity Warnings</h3>
          {filesWithFindings.length === 0 ? (
            <p className="text-xs text-slate-400">No code health rule violations found in the scanned files.</p>
          ) : (
            <div className="space-y-2">
              {filesWithFindings.map(([filePath, info]) => (
                <div key={filePath} className="border border-[#2b313c] bg-[#0e1013] p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-sky-300">{filePath}</span>
                    <div className="flex items-center gap-2">
                      <span className={info.level === 'alert' ? 'badge badge-red' : 'badge badge-yellow'}>
                        Score {info.score.toFixed(1)}/10{info.hotspot ? ' · Hotspot' : ''}
                      </span>
                      <button className="text-sky-300 text-xs" onClick={() => onInspect(filePath)}>
                        Inspect
                      </button>
                    </div>
                  </div>
                  {info.findings.map((f, idx) => (
                    <p key={idx} className="text-xs text-amber-200 flex items-center gap-2">
                      <span>{healthFindingText(f)}</span>
                      {f.line != null && (
                        <button
                          type="button"
                          className="text-sky-300 underline shrink-0"
                          onClick={() => onOpenLine(filePath, f.line!)}
                        >
                          Open (L{f.line})
                        </button>
                      )}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
