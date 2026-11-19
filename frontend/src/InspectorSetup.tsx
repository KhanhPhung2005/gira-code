import { AlertTriangle, CheckCircle2, Cpu, Database, FolderGit2, GitCommitHorizontal, KeyRound, Play, ShieldCheck } from 'lucide-react';

export type RepositoryState = {
  status: 'checking' | 'ready' | 'missing_token' | 'token_invalid' | 'offline' | 'wrong_backend' | 'invalid_config' | 'demo';
  workspacePath?: string; endpoint?: string; rootPath?: string; branch?: string | null;
  fullCommitHash?: string; shallow?: boolean; pilotModelEnabled?: boolean;
  configuration?: { exclusions?: string[]; max_files?: number; max_commits?: number; function_policy?: string };
  warnings?: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
};

type Props = {
  workspace: string; revision: string; onRevision(value: string): void; onScan(): void;
  onToken(): void; scanning: boolean; repository: RepositoryState | null;
  resultFiles: number | null; resultWarnings: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
  sourceType?: 'local' | 'github';
  onSourceType?: (type: 'local' | 'github') => void;
  githubUrl?: string;
  onGithubUrl?: (url: string) => void;
};

const card = 'border border-[#2a3039] bg-[#14171c] p-4';
const heading = 'text-[11px] font-bold tracking-[0.08em] uppercase text-slate-300';
const label = 'text-[10px] uppercase tracking-widest text-slate-500';

function statusText(status: RepositoryState['status'] | undefined): string {
  switch (status) {
    case 'ready': return 'Connected';
    case 'missing_token': return 'Token required';
    case 'token_invalid': return 'Invalid token';
    case 'offline': return 'Cannot connect to backend';
    case 'wrong_backend': return 'Wrong backend';
    case 'invalid_config': return 'Invalid backend URL';
    case 'demo': return 'Demo mode';
    default: return 'Checking...';
  }
}

export function InspectorSetup({ workspace, revision, onRevision, onScan, onToken, scanning,
  repository, resultFiles, resultWarnings, sourceType = 'local', onSourceType, githubUrl = '', onGithubUrl }: Props) {
  const root = repository?.rootPath || workspace;
  const parts = root.split(/[\\/]/).filter(Boolean);
  const name = parts.length ? parts[parts.length - 1] : 'No Git root open';
  const ready = repository?.status === 'ready';
  const warnings = [...(repository?.warnings ?? []), ...resultWarnings].filter((warning, index, all) =>
    all.findIndex(item => item.code === warning.code && item.file_path === warning.file_path) === index);

  return <div className="space-y-3 text-xs">
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
      <div className="space-y-3">
        <section className={card}>
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className={heading}>▣ 1. Target Repository & Source</h2>
            <span className={ready ? 'text-emerald-400 text-[10px]' : 'text-amber-300 text-[10px]'}>{statusText(repository?.status)}</span></div>

          <div className="flex gap-1 mb-3 bg-[#0e1013] p-1 border border-[#2a3039]">
            <button
              type="button"
              onClick={() => onSourceType?.('local')}
              className={`flex-1 py-1 px-2 text-center text-xs font-semibold rounded transition-all ${
                sourceType === 'local'
                  ? 'bg-[#087dcc] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Local Workspace
            </button>
            <button
              type="button"
              onClick={() => onSourceType?.('github')}
              className={`flex-1 py-1 px-2 text-center text-xs font-semibold rounded transition-all ${
                sourceType === 'github'
                  ? 'bg-[#087dcc] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              GitHub URL
            </button>
          </div>

          {sourceType === 'local' ? (
            <div className="space-y-2 bg-[#0e1013] p-3 font-mono">
              <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Repository</span><span className="text-slate-200 break-all">{name}</span></div>
              <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Workspace path</span><span className="text-slate-300 break-all">{workspace || 'Not opened'}</span></div>
              <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Backend root</span><span className="text-slate-300 break-all">{repository?.rootPath ?? 'Unverified'}</span></div>
            </div>
          ) : (
            <div className="space-y-2 bg-[#0e1013] p-3 font-mono">
              <label htmlFor="githubUrl" className={label}>Public GitHub Repository URL</label>
              <div className="mt-1 flex items-center gap-2 border border-[#343b48] bg-[#14171c] px-3 py-2">
                <FolderGit2 className="h-4 w-4 text-sky-400 shrink-0" />
                <input
                  id="githubUrl"
                  value={githubUrl}
                  onChange={event => onGithubUrl?.(event.target.value)}
                  placeholder="https://github.com/pallets/jinja"
                  className="w-full bg-transparent font-mono text-slate-100 outline-none text-xs"
                  aria-label="GitHub Repository URL"
                />
              </div>
              <p className="text-[11px] text-slate-400 font-sans mt-1">
                Backend will import the public repository via GitHub API and extract Git metrics.
              </p>
            </div>
          )}

          {sourceType === 'local' && ready && repository.rootPath && workspace && repository.rootPath.toLowerCase().replace(/\\/g, '/') !== workspace.toLowerCase().replace(/\\/g, '/') &&
            <p className="mt-2 text-amber-300">Workspace and backend Git root differ. Open the matching repository before scanning.</p>}
        </section>

        <section className={card}>
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className={heading}>⌁ 2. Revision & commit target</h2>
            <span className="font-mono text-sky-400 text-[10px]">{repository?.fullCommitHash?.slice(0, 12) ?? 'Unverified'}</span></div>
          <label htmlFor="revision" className={label}>Branch, tag or commit SHA</label>
          <div className="mt-1 flex items-center gap-2 border border-[#343b48] bg-[#0e1013] px-3 py-2">
            <GitCommitHorizontal className="h-4 w-4 text-sky-400 shrink-0" />
            <input id="revision" value={revision} onChange={event => onRevision(event.target.value)}
              className="w-full bg-transparent font-mono text-slate-100 outline-none" aria-label="Git revision" />
          </div>
          <div className="mt-3 space-y-1 bg-[#0e1013] p-3 font-mono">
            <p><span className="text-slate-500">Branch HEAD: </span>{repository?.branch ?? 'Detached or unverified'}</p>
            <p className="break-all"><span className="text-slate-500">HEAD SHA: </span>{repository?.fullCommitHash ?? 'Unverified'}</p>
          </div>
        </section>

        {warnings.some(warning => warning.code === 'DIRTY_WORKING_TREE') && <section className="border-l-4 border-amber-400 bg-[#2a2415] p-4">
          <h3 className="font-bold text-amber-300 uppercase tracking-wider">⚠ Working tree has uncommitted changes</h3>
          <p className="mt-2 leading-5 text-slate-200">Scan only analyzes code at the selected commit. Uncommitted modifications will not be included in the report.</p>
        </section>}
      </div>

      <div className="space-y-3">
        <section className={card}>
          <div className="mb-3 flex items-center justify-between"><h2 className={heading}>▣ 3. Scan scope & pipeline</h2><span className="text-[10px] text-sky-400">LOCAL</span></div>
          <div className="space-y-2 bg-[#0e1013] p-3">
            <div className="flex justify-between gap-3"><span className="text-slate-400">File type</span><span className="font-mono">Python (*.py)</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">Files in report</span><span className="font-mono">{resultFiles == null ? 'Not scanned' : resultFiles}</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">File limit</span><span className="font-mono">{repository?.configuration?.max_files ?? '—'}</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">Commit limit</span><span className="font-mono">{repository?.configuration?.max_commits ?? '—'}</span></div>
            <div className="pt-1 text-slate-400">Excluded folders: <span className="font-mono text-slate-300">{repository?.configuration?.exclusions?.join(', ') ?? 'Config not loaded'}</span></div>
          </div>
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between border border-[#272d36] bg-[#1b1f25] px-3 py-2"><span className="flex items-center gap-2"><FolderGit2 className="h-4 w-4 text-sky-400" />Git history + Python AST</span><span className="text-[10px] text-slate-400">{ready ? 'READY' : 'WAITING'}</span></div>
            <div className="flex items-center justify-between border border-[#272d36] bg-[#1b1f25] px-3 py-2"><span className="flex items-center gap-2"><Cpu className="h-4 w-4 text-sky-400" />ML pilot</span><span className="text-[10px] text-amber-300">{repository?.pilotModelEnabled ? 'PILOT' : 'DISABLED'}</span></div>
          </div>
        </section>
        <section className={card}>
          <button className="w-full bg-[#087dcc] px-4 py-3 font-bold uppercase tracking-wider text-white disabled:opacity-50"
            disabled={scanning || !revision.trim() || (sourceType === 'github' && !githubUrl.trim())} onClick={onScan}>
            <span className="inline-flex items-center gap-2"><Play className="h-4 w-4" />{scanning ? 'Scanning…' : sourceType === 'github' ? 'Scan GitHub Repository' : 'Scan repository'}</span>
          </button>
          <p className="mt-2 text-[11px] leading-4 text-slate-400">
            {sourceType === 'github'
              ? 'Backend imports GitHub public tree at selected revision into a local session sandbox.'
              : 'Backend analyzes Git blobs at the selected commit; does not execute repository code.'}
          </p>
        </section>
        <section className={card}>
          <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-sky-400" /><h3 className={heading}>Local Daemon Connection</h3></div>
          <p className="mt-2 leading-5 text-slate-300">{repository?.endpoint ?? 'No backend endpoint'} · {statusText(repository?.status)}</p>
          <p className="text-slate-400">Token is securely stored in VS Code SecretStorage.</p>
          <button className="mt-3 inline-flex items-center gap-2 text-sky-300" onClick={onToken}><KeyRound className="h-4 w-4" />Enter / update session token</button>
        </section>
      </div>
    </div>

    <section className={card}>
      <div className="mb-3 flex items-center justify-between"><h2 className={heading}>◈ 4. Diagnostic resilience & warnings</h2><span className="text-[10px] text-slate-500">{warnings.length} warnings</span></div>
      {warnings.length ? <div className="grid gap-2 lg:grid-cols-2">{warnings.map((warning, index) => <div key={`${warning.code}:${warning.file_path}:${index}`} className="border border-[#353037] bg-[#211c20] p-3">
        <p className="flex items-center gap-2 font-mono text-amber-300"><AlertTriangle className="h-3 w-3" />{warning.code ?? 'WARNING'}</p>
        <p className="mt-1 text-slate-200">{warning.file_path ? `${warning.file_path}: ` : ''}{warning.message}</p>
        {warning.next_action && <p className="mt-2 text-slate-400">{warning.next_action}</p>}
      </div>)}</div> : <div className="flex items-center gap-2 text-slate-400"><CheckCircle2 className="h-4 w-4 text-emerald-500" />No warnings from backend or scan results.</div>}
      {repository?.shallow && <p className="mt-2 flex gap-2 text-amber-300"><Database className="h-4 w-4" />Repository is a shallow clone; historical metrics may be incomplete.</p>}
    </section>
  </div>;
}
