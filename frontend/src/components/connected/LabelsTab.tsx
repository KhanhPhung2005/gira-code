import { AlertTriangle, Bug, RefreshCw } from 'lucide-react';
import { metric, pct, type Candidates, type CommitLabel, type Probability, type ScanResult } from '../../types/gira';

type Props = {
  result: ScanResult | null;
  candidates: Candidates | null;
  labelsError: string;
  pending: Record<string, boolean>;
  probability: Probability | null;
  probabilityError: string;
  onReload: () => void;
  onLabel: (commit: string, value: CommitLabel | null) => void;
  onRequestProbability: () => void;
};

export function LabelsTab({
  result,
  candidates,
  labelsError,
  pending,
  probability,
  probabilityError,
  onReload,
  onLabel,
  onRequestProbability,
}: Props) {
  if (!result || result.demo) {
    return (
      <section className="gira-card text-sm text-slate-400">
        Scan a real repository (not sample data) before confirming bug fixes.
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className="gira-card space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-lg flex gap-2 items-center">
            <Bug className="w-4 h-4 text-sky-400" /> Confirm bug-fix commits
          </h2>
          <button className="btn-secondary text-xs" onClick={onReload}>
            <RefreshCw className="w-3 h-3" /> Reload
          </button>
        </div>
        <p className="text-xs text-slate-400">
          Mark which commits in the {candidates?.lookback_days ?? 360} days before the snapshot are <b>real bug fixes</b>.
          GIRA uses these labels to estimate this repository&apos;s own defect rate, then splits it across files by churn.
          Only GitHub accounts with <b>push</b> permission on the repository can label.
        </p>
        <p className="text-xs text-slate-400">
          The list holds every commit mentioning fix/bug plus 20 random commits. The random group estimates bug fixes that
          do not say &quot;fix&quot;.
        </p>
        {candidates && (
          <>
            <div className="h-2 bg-slate-800 rounded">
              <div
                className="h-full bg-emerald-500 rounded"
                style={{ width: `${candidates.required ? (100 * candidates.labeled) / candidates.required : 100}%` }}
              />
            </div>
            <p className="text-xs">
              {`Labeled ${candidates.labeled}/${candidates.required} commits`}
              {candidates.github_repository
                ? ` · GitHub: ${candidates.github_repository}`
                : ' · The repository has no github.com remote, so permission cannot be verified'}
            </p>
          </>
        )}
        {labelsError && (
          <p className="text-xs text-amber-300 flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {labelsError}
          </p>
        )}
        {!candidates && !labelsError && <p className="text-xs text-slate-400">Loading commits…</p>}
      </section>

      {candidates && (
        <section className="gira-card overflow-x-auto">
          <table className="gira-table w-full">
            <thead>
              <tr>
                <th>Commit</th>
                <th>Date</th>
                <th>Subject</th>
                <th>Reason</th>
                <th>Product files</th>
                <th>Label</th>
              </tr>
            </thead>
            <tbody>
              {candidates.commits.map((c) => (
                <tr key={c.commit}>
                  <td className="font-mono text-xs">
                    {candidates.github_repository ? (
                      <a
                        className="text-sky-300"
                        href={`https://github.com/${candidates.github_repository}/commit/${c.commit}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {c.commit.slice(0, 9)}
                      </a>
                    ) : (
                      c.commit.slice(0, 9)
                    )}
                  </td>
                  <td>{new Date(c.committed_at * 1000).toLocaleDateString('en-US')}</td>
                  <td className="max-w-[420px]">
                    {c.subject}
                    <div className="text-[10px] text-slate-500 font-mono">
                      {c.files_preview.join(', ')}
                      {c.product_files_touched > c.files_preview.length
                        ? ` +${c.product_files_touched - c.files_preview.length}`
                        : ''}
                    </div>
                  </td>
                  <td>{c.reason === 'keyword' ? 'Mentions fix/bug' : 'Random sample'}</td>
                  <td>{c.product_files_touched}</td>
                  <td className="whitespace-nowrap">
                    <button
                      disabled={pending[c.commit]}
                      className={c.label === 'bugfix' ? 'badge badge-yellow' : 'btn-secondary text-xs'}
                      onClick={() => onLabel(c.commit, 'bugfix')}
                    >
                      Bug fix
                    </button>{' '}
                    <button
                      disabled={pending[c.commit]}
                      className={c.label === 'not_bugfix' ? 'badge badge-blue' : 'btn-secondary text-xs'}
                      onClick={() => onLabel(c.commit, 'not_bugfix')}
                    >
                      Not a fix
                    </button>{' '}
                    {c.label && (
                      <button
                        disabled={pending[c.commit]}
                        className="text-slate-500 text-xs"
                        onClick={() => onLabel(c.commit, null)}
                      >
                        Clear
                      </button>
                    )}
                    {c.labeled_by && <div className="text-[10px] text-slate-500">by {c.labeled_by}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!candidates.commits.length && (
            <p className="text-xs text-slate-400 mt-2">No commits changed product files in this period.</p>
          )}
        </section>
      )}

      {candidates && (
        <section className="gira-card space-y-2 overflow-x-auto">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Probability of a bug fix in the next 90 days</h3>
            <button className="btn-secondary text-xs" disabled={!candidates.complete} onClick={onRequestProbability}>
              Compute probability
            </button>
          </div>
          {!candidates.complete && (
            <p className="text-xs text-slate-400">{`Label all ${candidates.required} commits to unlock.`}</p>
          )}
          {probabilityError && <p className="text-xs text-amber-300">{probabilityError}</p>}
          {probability && (
            <>
              <p className="text-xs">
                <span className="badge badge-blue">VALIDATED ON HOLDOUT v5</span>
                <span className="badge badge-yellow">NOT CALIBRATED IN HUMAN-LABEL PILOT A1</span>
                {probability.reproduction_h5 !== 'passed' && (
                  <span className="badge badge-yellow">Awaiting reproduction on team machine</span>
                )}{' '}
                {`Share of this repository's files expected to get a bug fix within ${probability.horizon_days} days:`}{' '}
                <b>{pct(probability.repository_rate.estimate)}</b> (90% interval:{' '}
                {pct(probability.repository_rate.interval90[0])} – {pct(probability.repository_rate.interval90[1])}).
                Rates in the last 4 quarters: {probability.repository_rate.past_quarter_rates.map(pct).join(' · ')}. Share
                of bug fixes not saying &quot;fix&quot;: {pct(probability.repository_rate.missed_fix_rate)}.
              </p>
              <p className="text-xs text-slate-400">
                {`With automatic bug-fix labels on 13 unseen repositories (holdout v5) the probabilities matched reality (ECE 0.018) and the 90% interval contained the true rate in all 13. With human labels on 4 public repositories (pilot amendment A1, November 2026) they did not: ECE 0.155, and in one repository 44% of files needed a fix while the estimate was 5%. Treat these numbers as rough estimates, not a diagnosis; the interval is wide because a repository's defect rate varies a lot between quarters. ${probability.excluded_files} test/docs/script files are excluded.`}
              </p>
              <table className="gira-table w-full">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Churn</th>
                    <th>Probability</th>
                    <th>90% interval</th>
                  </tr>
                </thead>
                <tbody>
                  {probability.files.map((f) => (
                    <tr key={f.path}>
                      <td className="font-mono text-xs">{f.path}</td>
                      <td>{metric(f.churn)}</td>
                      <td>
                        <b>{pct(f.probability)}</b>
                      </td>
                      <td className="text-slate-400">
                        {pct(f.interval90[0])} – {pct(f.interval90[1])}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}
    </div>
  );
}
