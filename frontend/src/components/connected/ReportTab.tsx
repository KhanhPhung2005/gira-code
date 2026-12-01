import { AlertTriangle, Download, FileCode2, RefreshCw } from 'lucide-react';
import {
  FUNCTION_TOP,
  functionPriorityText,
  reasonSummary,
  reviewTier,
  reviewTierText,
  warningText,
} from '../../explain';
import {
  metric,
  mlWhy,
  type ExportStatus,
  type FileRow,
  type FunctionRow,
  type RankingMode,
  type ScanResult,
} from '../../types/gira';

type Props = {
  result: ScanResult | null;
  rankedFiles: FileRow[];
  rankedFunctions: FunctionRow[];
  rankingMode: RankingMode;
  exportStatus: ExportStatus | null;
  onRankingMode: (mode: RankingMode) => void;
  onExportCsv: () => void;
  onCodeWarnings: () => void;
  onRescan: () => void;
  onInspect: (path: string) => void;
};

export function ReportTab({
  result,
  rankedFiles,
  rankedFunctions,
  rankingMode,
  exportStatus,
  onRankingMode,
  onExportCsv,
  onCodeWarnings,
  onRescan,
  onInspect,
}: Props) {
  if (!result) {
    return (
      <section className="gira-card text-sm text-slate-400">
        No real scan result yet. Open Setup &amp; Scan to start.
      </section>
    );
  }

  const files = result.files ?? [];
  const functions = result.functions ?? [];
  const priority = result.review_priority;
  const ml = result.ml_ranking;
  const health = result.code_health;
  const hasTiers = !!ml && !!priority;
  const byMl = rankingMode === 'ml' && !!ml;
  const byTier = rankingMode === 'tier' && hasTiers;
  const byHotspot = rankingMode === 'hotspot' && !!health;
  const tierOf = (path: string) => (hasTiers ? reviewTier(priority![path]?.top, ml!.files[path]?.top) : null);
  const tierCount = (tier: number) => (hasTiers ? files.filter((file) => tierOf(file.path) === tier).length : 0);
  const priorityCount = priority ? Object.values(priority).filter((item) => item.top).length : 0;
  const topFunctions = functions.filter((fn) => (fn.priority_percentile ?? 0) >= FUNCTION_TOP).length;
  const totalChurn = files.reduce((sum, file) => sum + (file.churn ?? 0), 0);
  const hasPilot = !!result.pilot_scores;

  return (
    <>
      <section className="gira-card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-lg">Analysis result</h2>
          <div className="flex gap-2">
            <button className="btn-secondary text-xs" onClick={onExportCsv}>
              <Download className="w-3 h-3" /> Export CSV
            </button>
            {!result.demo && (
              <button className="btn-secondary text-xs" onClick={onCodeWarnings}>
                <AlertTriangle className="w-3 h-3" /> Code warnings
              </button>
            )}
            <button className="btn-secondary text-xs" onClick={onRescan}>
              <RefreshCw className="w-3 h-3" /> Rescan
            </button>
          </div>
        </div>
        {exportStatus && (
          <p className={`text-xs break-all ${exportStatus.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
            {exportStatus.text}
          </p>
        )}
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="badge badge-blue">{result.demo ? 'SAMPLE DATA' : 'REAL GIT'}</span>
          {hasPilot && <span className="badge badge-yellow">Unvalidated ML pilot</span>}
          {priority && (
            <span className="badge badge-blue">{`Review priority (holdout v6): ${priorityCount} files in top 20%`}</span>
          )}
          {ml && (
            <span className="badge badge-yellow">{`ML ranking available (experimental): ${ml.flagged} files in ML top 20%`}</span>
          )}
          {health && (
            <span className={health.hotspots ? 'badge badge-yellow' : 'badge badge-blue'}>
              {`Code health (rule-based): ${health.hotspot_policy ? `${health.hotspots} hotspots` : 'hotspots need full history'}`}
            </span>
          )}
          {hasTiers && (
            <span className="badge badge-yellow">
              {`Review tiers: ${tierCount(1)} files where churn + ML agree · ${tierCount(2)} flagged by one`}
            </span>
          )}
        </div>
        <p className="font-mono text-xs break-all">Commit: {result.full_commit_hash}</p>
        <p className="text-xs text-slate-400">
          Revision: {result.revision} · Schema: {result.feature_schema_version ?? 'Git prototype'} ·{' '}
          {`${files.length} files · ${functions.length} functions · ${metric(totalChurn)} churn lines`}
        </p>
        {result.snapshot_timestamp && (
          <p className="text-xs text-slate-400">
            Snapshot: {new Date(result.snapshot_timestamp * 1000).toLocaleString('en-US')}
          </p>
        )}
        {result.function_analysis && (
          <p className="text-xs text-slate-400">
            {`Function analysis: ${result.function_analysis.function_analysis_status} · ${result.function_analysis.parsed_files} files parsed · ${result.function_analysis.failed_files} failed · ${result.function_analysis.skipped_files} skipped`}
          </p>
        )}
        {result.history_complete === false && (
          <p className="text-xs text-amber-300">Git history is incomplete; some history metrics may be missing.</p>
        )}
        {result.warnings.map((warning, index) => (
          <p key={index} className="text-xs text-amber-200 flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {warning.file_path ? `${warning.file_path}: ` : ''}
            {warning.message}
          </p>
        ))}
      </section>

      <section className="gira-card overflow-x-auto">
        <h3 className="font-semibold mb-1 flex gap-2">
          <FileCode2 className="w-4 h-4 text-sky-400" /> File review priority{' '}
          <span className="badge badge-blue">Churn statistics · validated on holdout</span>
        </h3>
        {(ml || health) && (
          <div className="flex flex-wrap items-center gap-2 text-xs mb-2">
            <span className="text-slate-400">Order by:</span>
            <button
              className={rankingMode === 'churn' ? 'badge badge-blue' : 'btn-secondary text-xs'}
              onClick={() => onRankingMode('churn')}
            >
              Churn (official)
            </button>
            {ml && (
              <button
                className={rankingMode === 'ml' ? 'badge badge-yellow' : 'btn-secondary text-xs'}
                onClick={() => onRankingMode('ml')}
              >
                ML rank_v6 (experimental)
              </button>
            )}
            {hasTiers && (
              <button
                className={rankingMode === 'tier' ? 'badge badge-yellow' : 'btn-secondary text-xs'}
                onClick={() => onRankingMode('tier')}
              >
                Review tiers (churn + ML)
              </button>
            )}
            {health && (
              <button
                className={rankingMode === 'hotspot' ? 'badge badge-yellow' : 'btn-secondary text-xs'}
                onClick={() => onRankingMode('hotspot')}
              >
                Hotspots (churn + code health)
              </button>
            )}
          </div>
        )}
        {byHotspot && (
          <p className="text-xs text-amber-200 mb-2">
            Code health is a rule-based 1–10 maintainability score (code-health-rules-v1): it starts at 10 and loses
            points for complex, long or deeply nested functions, many parameters, large files and many complex
            functions. A hotspot is a file in the official churn top 20% whose health is below 8: it changes often and
            is hard to maintain, so refactor or review it first. Code health is not a defect probability and was not
            validated against bug fixes; it replaces no official ranking.
          </p>
        )}
        {byTier && (
          <p className="text-xs text-amber-200 mb-2">
            {`Review tiers combine the two rankings: Tier 1 = in both the churn top 20% and the ML top 20% (review first), Tier 2 = in only one of them, Tier 3 = in neither; inside a tier files follow the churn order. The tiers are a way to read the two rankings together, not a validated model: they were not tested on a holdout, and churn stays the official order. ${ml!.unscored.length} test/docs/script files have no tier.`}
          </p>
        )}
        {byMl && (
          <p className="text-xs text-amber-200 mb-2">
            {`Experimental ML order from the frozen learning-to-rank model rank_v6 (code size, commits in the last year, churn; trained on bug fixes of 20 open-source Python projects). On holdout v6 its top 20% caught ${(ml!.evidence.recall_at_20pct * 100).toFixed(1)}% of later-fixed files versus ${(ml!.evidence.churn_recall_at_20pct * 100).toFixed(1)}% for churn, but the gain is not statistically proven (95% CI ${ml!.evidence.delta_ci95[0] >= 0 ? '+' : ''}${(ml!.evidence.delta_ci95[0] * 100).toFixed(1)} to +${(ml!.evidence.delta_ci95[1] * 100).toFixed(1)} points), so churn stays the official order. ${ml!.unscored.length} test/docs/script files are not ranked by the model.`}
          </p>
        )}
        <p className="text-xs text-slate-400 mb-3">
          Churn is lines added + deleted in the analyzed history; it is not a defect probability.
          {priority &&
            ' The "Review priority" column marks the 20% of files with the highest churn in this repository (evaluated on holdout v6: it caught 58.6% of files with a bug fix within 90 days, versus about 20% at random). It is a suggested order, not a probability.'}
        </p>

        <table className="gira-table w-full">
          <thead>
            <tr>
              <th>File</th>
              <th>Added</th>
              <th>Deleted</th>
              <th>Churn</th>
              <th>Commits</th>
              <th>Authors</th>
              <th>LOC</th>
              {priority && <th>Review priority</th>}
              {priority && <th>Reasons / warnings</th>}
              {ml && <th>ML rank (exp.)</th>}
              {hasTiers && <th>Review tier</th>}
              {health && <th>Code health</th>}
              {byMl && <th>ML: main factors</th>}
              {hasPilot && <th>Pilot score</th>}
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {rankedFiles.map((file) => (
              <tr key={file.path}>
                <td className="font-mono text-xs">{file.path}</td>
                <td>{metric(file.added_lines)}</td>
                <td>{metric(file.deleted_lines)}</td>
                <td>{metric(file.churn)}</td>
                <td>{metric(file.touching_commits)}</td>
                <td>{metric(file.contributor_count)}</td>
                <td>{metric(file.loc)}</td>
                {priority && (
                  <td>
                    {priority[file.path]?.top ? (
                      <span className="badge badge-yellow">#{priority[file.path].rank} · Top 20%</span>
                    ) : (
                      <span className="text-slate-500">#{priority[file.path]?.rank ?? '—'}</span>
                    )}
                  </td>
                )}
                {priority && (
                  <td className="text-[11px] max-w-[360px]">
                    {reasonSummary(priority[file.path]).join(' · ') || <span className="text-slate-500">—</span>}
                    {(priority[file.path]?.warnings ?? []).map((w) => (
                      <div key={w.code} className="text-amber-300 flex gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        {warningText(w)}
                      </div>
                    ))}
                  </td>
                )}
                {ml && (
                  <td>
                    {ml.files[file.path] ? (
                      ml.files[file.path].top ? (
                        <span className="badge badge-yellow">#{ml.files[file.path].rank} · ML top 20%</span>
                      ) : (
                        <span className="text-slate-500">#{ml.files[file.path].rank}</span>
                      )
                    ) : (
                      <span className="text-slate-500" title="Not ranked by the model (test, docs or script file)">
                        —
                      </span>
                    )}
                  </td>
                )}
                {hasTiers && (
                  <td>
                    {(() => {
                      const tier = tierOf(file.path);
                      return (
                        <span
                          className={
                            tier === 1 ? 'badge badge-yellow' : tier === 2 ? 'badge badge-blue' : 'text-slate-500'
                          }
                        >
                          {reviewTierText(tier, priority![file.path]?.top)}
                        </span>
                      );
                    })()}
                  </td>
                )}
                {health && (
                  <td>
                    {health.files[file.path] ? (
                      <span
                        className={
                          health.files[file.path].level === 'alert'
                            ? 'badge badge-red'
                            : health.files[file.path].level === 'warning'
                            ? 'badge badge-yellow'
                            : 'badge badge-blue'
                        }
                      >
                        {health.files[file.path].score.toFixed(1)}
                        {health.files[file.path].hotspot ? ' · Hotspot' : ''}
                      </span>
                    ) : (
                      <span className="text-slate-500" title={health.unavailable[file.path] ?? 'Not scored'}>
                        —
                      </span>
                    )}
                  </td>
                )}
                {byMl && (
                  <td className="text-[11px] max-w-[300px]">
                    {ml!.files[file.path] ? (
                      mlWhy(ml!.files[file.path])
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>
                )}
                {hasPilot && <td>{result.pilot_scores?.[file.path]?.toFixed(3) ?? '—'}</td>}
                <td>
                  <button className="text-sky-300" onClick={() => onInspect(file.path)}>
                    Inspect
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!files.length && <p className="text-xs text-slate-400 mt-3">No Python files in the result.</p>}
      </section>

      <section className="gira-card overflow-x-auto">
        <h3 className="font-semibold mb-1 flex gap-2">
          Function review priority <span className="badge badge-yellow">Complexity rule · not ML</span>
        </h3>
        <p className="text-xs text-slate-400 mb-3">
          {`Ranked separately from files. Each function's complexity (decision points + 1) is compared with every function in the scan: "≥ 95%" means as complex as or more than 95% of functions. ${topFunctions} functions are in the top 10%. GIRA has no function-level defect labels, so this is not a defect prediction.`}
        </p>
        <table className="gira-table w-full">
          <thead>
            <tr>
              <th>File</th>
              <th>Function</th>
              <th>Lines</th>
              <th>Complexity</th>
              <th>Priority (rule)</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {rankedFunctions.map((fn, index) => (
              <tr key={`${fn.file_path}:${fn.qualified_name}:${index}`}>
                <td className="font-mono text-xs">{fn.file_path}</td>
                <td>{fn.qualified_name}</td>
                <td>
                  {fn.start_line}–{fn.end_line}
                </td>
                <td>{metric(fn.raw_complexity)}</td>
                <td>
                  {(fn.priority_percentile ?? 0) >= FUNCTION_TOP ? (
                    <span className="badge badge-yellow">{functionPriorityText(fn.priority_percentile)}</span>
                  ) : (
                    functionPriorityText(fn.priority_percentile)
                  )}
                </td>
                <td>
                  <button className="text-sky-300" onClick={() => onInspect(fn.file_path)}>
                    Inspect
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!functions.length && <p className="text-xs text-slate-400 mt-3">No function analysis results.</p>}
      </section>
    </>
  );
}
