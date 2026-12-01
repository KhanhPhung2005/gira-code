import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Database, FolderGit2, FolderOpen, GitBranch, GitCommitHorizontal, KeyRound, Play, ShieldCheck, Upload } from 'lucide-react';

export type RepositoryState = {
  status: 'checking' | 'ready' | 'missing_token' | 'token_invalid' | 'offline' | 'wrong_backend' | 'invalid_config' | 'demo';
  workspacePath?: string; endpoint?: string; rootPath?: string; branch?: string | null;
  fullCommitHash?: string; shallow?: boolean; pilotModelEnabled?: boolean;
  probabilityEnabled?: boolean | null; mlRankingAvailable?: boolean;
  configuration?: { exclusions?: string[]; max_files?: number; max_commits?: number; function_policy?: string };
  warnings?: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
};

type Props = {
  workspace: string; revision: string; onRevision(value: string): void; onScan(): void;
  onToken(): void; onGithubImport?(url: string): void; onBrowseFolder?(): void; onSelectFolder?(path: string): void;
  onUploadZip?(file: File): void;
  scanning: boolean; repository: RepositoryState | null;
  resultFiles: number | null; resultWarnings: Array<{ code?: string; message: string; file_path?: string | null; next_action?: string | null }>;
};

const card = 'border border-[#2a3039] bg-[#14171c] p-4';
const heading = 'text-[11px] font-bold tracking-[0.08em] uppercase text-slate-300';
const label = 'text-[10px] uppercase tracking-widest text-slate-500';

function statusText(status: RepositoryState['status'] | undefined): string {
  switch (status) {
    case 'ready': return 'Connected';
    case 'missing_token': return 'Token required';
    case 'token_invalid': return 'Invalid token';
    case 'offline': return 'Backend unreachable';
    case 'wrong_backend': return 'Wrong backend';
    case 'invalid_config': return 'Invalid backend address';
    case 'demo': return 'Sample data mode';
    default: return 'Checking';
  }
}

export function InspectorSetup({ workspace, revision, onRevision, onScan, onToken, onGithubImport, onBrowseFolder, onSelectFolder, onUploadZip, scanning,
  repository, resultFiles, resultWarnings }: Props) {
  const [githubUrl, setGithubUrl] = useState('');
  const [folderInput, setFolderInput] = useState(workspace);
  const [uploadingZip, setUploadingZip] = useState(false);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (workspace) setFolderInput(workspace);
  }, [workspace]);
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
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className={heading}>▣ 1. Local workspace target</h2>
            <span className={ready ? 'text-emerald-400 text-[10px]' : 'text-amber-300 text-[10px]'}>{statusText(repository?.status)}</span></div>
          <div className="space-y-2 bg-[#0e1013] p-3 font-mono">
            <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Repository</span><span className="text-slate-200 break-all">{name}</span></div>
            <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Workspace path</span><span className="text-slate-300 break-all">{workspace || 'Not open'}</span></div>
            <div className="grid grid-cols-[120px_1fr] gap-3"><span className={label}>Backend root</span><span className="text-slate-300 break-all">{repository?.rootPath ?? 'Not verified'}</span></div>
          </div>
          {(onBrowseFolder || onSelectFolder || onGithubImport) && <div className="mt-3 space-y-3 border-t border-[#272d36] pt-3">
            {(onBrowseFolder || onSelectFolder) && <div className="space-y-1.5">
              <label htmlFor="local-folder" className={label}>{'Choose local Git repository folder'}</label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-1 min-w-[220px] items-center gap-2 border border-[#343b48] bg-[#0e1013] px-3 py-1.5">
                  <FolderOpen className="h-4 w-4 text-sky-400 shrink-0" />
                  <input id="local-folder" value={folderInput} onChange={e => setFolderInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && onSelectFolder) onSelectFolder(folderInput); }}
                    placeholder="D:\path\to\git-repo"
                    className="w-full bg-transparent font-mono text-slate-100 outline-none" />
                </div>
                {onBrowseFolder && <button type="button" className="btn-secondary text-xs" onClick={onBrowseFolder}>
                  <FolderOpen className="h-3.5 w-3.5" /> {'Browse Folder…'}
                </button>}
                {onUploadZip && <>
                  <input ref={zipInputRef} type="file" accept=".zip" className="hidden" onChange={async e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setUploadingZip(true);
                    try { await onUploadZip(file); } finally { setUploadingZip(false); }
                  }} />
                  <button type="button" className="btn-secondary text-xs" disabled={uploadingZip} onClick={() => zipInputRef.current?.click()}>
                    <Upload className="h-3.5 w-3.5" /> {uploadingZip ? 'Uploading…' : 'Upload .zip'}
                  </button>
                </>}
              </div>
              {onUploadZip && <p className="text-[11px] text-slate-500">{'Upload a .zip archive of a Git project containing .git (works both on localhost and deployed web).'}</p>}
            </div>}
            {onGithubImport && <div className="space-y-1.5">
              <label htmlFor="github-url" className={label}>{'Or switch target via GitHub URL'}</label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-1 min-w-[220px] items-center gap-2 border border-[#343b48] bg-[#0e1013] px-3 py-1.5">
                  <GitBranch className="h-4 w-4 text-sky-400 shrink-0" />
                  <input id="github-url" value={githubUrl} onChange={e => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/owner/repo"
                    className="w-full bg-transparent font-mono text-slate-100 outline-none" />
                </div>
                <button type="button" className="btn-secondary text-xs" onClick={() => onGithubImport(githubUrl)}>
                  {githubUrl.trim() ? 'Load GitHub Repo' : 'Use Default Local'}
                </button>
              </div>
            </div>}
          </div>}
          {ready && repository.rootPath && workspace && repository.rootPath.toLowerCase().replace(/\\/g, '/') !== workspace.toLowerCase().replace(/\\/g, '/') &&
            <p className="mt-2 text-amber-300">{'The workspace differs from the backend Git root. Open the right repository before scanning.'}</p>}
        </section>

        <section className={card}>
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className={heading}>⌁ 2. Revision & commit target</h2>
            <span className="font-mono text-sky-400 text-[10px]">{repository?.fullCommitHash?.slice(0, 12) ?? 'Not verified'}</span></div>
          <label htmlFor="revision" className={label}>{'Branch, tag or commit SHA'}</label>
          <div className="mt-1 flex items-center gap-2 border border-[#343b48] bg-[#0e1013] px-3 py-2">
            <GitCommitHorizontal className="h-4 w-4 text-sky-400 shrink-0" />
            <input id="revision" value={revision} onChange={event => onRevision(event.target.value)}
              className="w-full bg-transparent font-mono text-slate-100 outline-none" aria-label="Git revision" />
          </div>
          <div className="mt-3 space-y-1 bg-[#0e1013] p-3 font-mono">
            <p><span className="text-slate-500">Branch HEAD: </span>{repository?.branch ?? 'Detached or not verified'}</p>
            <p className="break-all"><span className="text-slate-500">HEAD SHA: </span>{repository?.fullCommitHash ?? 'Not verified'}</p>
          </div>
        </section>

        {warnings.some(warning => warning.code === 'DIRTY_WORKING_TREE') && <section className="border-l-4 border-amber-400 bg-[#2a2415] p-4">
          <h3 className="font-bold text-amber-300 uppercase tracking-wider">{'⚠ Working tree has uncommitted changes'}</h3>
          <p className="mt-2 leading-5 text-slate-200">{'The scan only analyzes code at the selected commit. Uncommitted changes are not included.'}</p>
        </section>}
      </div>

      <div className="space-y-3">
        <section className={card}>
          <div className="mb-3 flex items-center justify-between"><h2 className={heading}>▣ 3. Scan scope & pipeline</h2><span className="text-[10px] text-sky-400">LOCAL</span></div>
          <div className="space-y-2 bg-[#0e1013] p-3">
            <div className="flex justify-between gap-3"><span className="text-slate-400">{'File type'}</span><span className="font-mono">Python (*.py)</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">{'Files in report'}</span><span className="font-mono">{resultFiles == null ? 'Not scanned' : resultFiles}</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">{'File limit'}</span><span className="font-mono">{repository?.configuration?.max_files ?? '—'}</span></div>
            <div className="flex justify-between gap-3"><span className="text-slate-400">{'Commit limit'}</span><span className="font-mono">{repository?.configuration?.max_commits ?? '—'}</span></div>
            <div className="pt-1 text-slate-400">{'Excluded folders'}: <span className="font-mono text-slate-300">{repository?.configuration?.exclusions?.join(', ') ?? 'Configuration not loaded'}</span></div>
          </div>
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between border border-[#272d36] bg-[#1b1f25] px-3 py-2"><span className="flex items-center gap-2"><FolderGit2 className="h-4 w-4 text-sky-400" />Git history + Python AST</span><span className="text-[10px] text-slate-400">{ready ? 'READY' : 'WAITING FOR BE'}</span></div>
            <div className="flex items-center justify-between border border-[#272d36] bg-[#1b1f25] px-3 py-2"><span className="flex items-center gap-2"><Cpu className="h-4 w-4 text-sky-400" />Defect probability v5</span><span className="text-[10px] text-emerald-300">{repository?.probabilityEnabled == null ? '—' : repository.probabilityEnabled ? 'ON' : 'OFF'}</span></div>
            <div className="flex items-center justify-between border border-[#272d36] bg-[#1b1f25] px-3 py-2"><span className="flex items-center gap-2"><Cpu className="h-4 w-4 text-sky-400" />ML ranking rank_v6</span><span className="text-[10px] text-amber-300">{repository?.mlRankingAvailable ? 'EXPERIMENTAL · toggle in report' : '—'}</span></div>
          </div>
        </section>
        <section className={card}>
          <button className="w-full bg-[#087dcc] px-4 py-3 font-bold uppercase tracking-wider text-white disabled:opacity-50"
            disabled={scanning || !revision.trim()} onClick={onScan}><span className="inline-flex items-center gap-2"><Play className="h-4 w-4" />{scanning ? 'Scanning…' : 'Scan repository'}</span></button>
          <p className="mt-2 text-[11px] leading-4 text-slate-400">{'The backend reads Git blobs at the selected commit; repository code is never executed.'}</p>
        </section>
        <section className={card}>
          <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-sky-400" /><h3 className={heading}>{'Local connection'}</h3></div>
          <p className="mt-2 leading-5 text-slate-300">{repository?.endpoint ?? 'No backend address'} · {statusText(repository?.status)}</p>
          <p className="text-slate-400">{'The token is kept in VS Code SecretStorage.'}</p>
          <button className="mt-3 inline-flex items-center gap-2 text-sky-300" onClick={onToken}><KeyRound className="h-4 w-4" />{'Enter / change session token'}</button>
        </section>
      </div>
    </div>

    <section className={card}>
      <div className="mb-3 flex items-center justify-between"><h2 className={heading}>◈ 4. Diagnostic resilience & warnings</h2><span className="text-[10px] text-slate-500">{warnings.length} {'warnings'}</span></div>
      {warnings.length ? <div className="grid gap-2 lg:grid-cols-2">{warnings.map((warning, index) => <div key={`${warning.code}:${warning.file_path}:${index}`} className="border border-[#353037] bg-[#211c20] p-3">
        <p className="flex items-center gap-2 font-mono text-amber-300"><AlertTriangle className="h-3 w-3" />{warning.code ?? 'WARNING'}</p>
        <p className="mt-1 text-slate-200">{warning.file_path ? `${warning.file_path}: ` : ''}{warning.message}</p>
        {warning.next_action && <p className="mt-2 text-slate-400">{warning.next_action}</p>}
      </div>)}</div> : <div className="flex items-center gap-2 text-slate-400"><CheckCircle2 className="h-4 w-4 text-emerald-500" />{'No warnings from the backend or the scan result.'}</div>}
      {repository?.shallow && <p className="mt-2 flex gap-2 text-amber-300"><Database className="h-4 w-4" />{'The repository is a shallow clone; history metrics may be missing.'}</p>}
    </section>
  </div>;
}
